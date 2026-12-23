import { downloadCsv } from '../lib/csv';
import { paymentExceptions } from '../api';
import { Empty, ErrorBox, Modal, Spinner, rupees, useAsync } from './ui';

const LIMIT = 100;
const labels = {
  PAID_WITHOUT_RECEIPT: 'Paid without a receipt',
  UNBOUND_PROVIDER_ORDER: 'Order missing a provider reference',
  PROVIDER_STATUS_REQUIRED: 'Provider status needs checking',
};

export default function PaymentExceptions({ schoolId, sessionId, onClose }: {
  schoolId: string; sessionId: string; onClose: () => void;
}) {
  const report = useAsync(() => paymentExceptions(LIMIT), [schoolId, sessionId]);
  const rows = report.data ?? [];
  return (
    <Modal title="Payment reconciliation" onClose={onClose} wide>
      <p>Up to {LIMIT} open exceptions in the current school and session, oldest first.</p>
      <div className="toolbar">
        <button className="btn small" onClick={report.reload} disabled={report.loading}>Refresh report</button>
        <button className="btn small" disabled={report.loading || !!report.error || rows.length === 0} onClick={() =>
          downloadCsv('payment-reconciliation.csv', ['Reference', 'Fee record', 'Status', 'Amount (INR)', 'Date', 'Issue'],
            rows.map(row => [row.reference, row.fee_id, row.status, (row.amount / 100).toFixed(2),
              row.created_at, labels[row.issue] ?? row.issue]))}>Export displayed rows</button>
      </div>
      {report.loading ? <Spinner /> : report.error ? <ErrorBox message={report.error} /> : rows.length === 0
        ? <Empty>No open payment exceptions in this report.</Empty>
        : <table className="data stack-mobile">
            <thead><tr><th>Reference</th><th>Fee record</th><th>Status</th><th>Amount</th><th>Issue</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.reference}>
              <td data-label="Reference">{row.reference}</td>
              <td data-label="Fee record">{row.fee_id}</td>
              <td data-label="Status">{row.status}</td>
              <td data-label="Amount">{rupees(row.amount)}</td>
              <td data-label="Issue">{labels[row.issue] ?? row.issue}</td>
            </tr>)}</tbody>
          </table>}
    </Modal>
  );
}
