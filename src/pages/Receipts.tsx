import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Pill, Spinner, rupees, useAsync } from '../components/ui';

function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Receipts() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const receipts = useAsync(() => api.listFeeReceipts(ctx), [ctx.schoolId, ctx.sessionId]);
  const orders = useAsync(() => api.listRazorpayOrders(ctx), [ctx.schoolId, ctx.sessionId]);
  const fees = useAsync(() => api.listFeeRecords(ctx), [ctx.schoolId, ctx.sessionId]);

  if (receipts.loading || orders.loading || fees.loading) return <Spinner />;
  if (receipts.error || !receipts.data) return <ErrorBox message={receipts.error ?? 'Failed to load receipts'} />;
  if (orders.error || !orders.data) return <ErrorBox message={orders.error ?? 'Failed to load orders'} />;
  if (fees.error || !fees.data) return <ErrorBox message={fees.error ?? 'Failed to load fees'} />;

  const orderById = new Map(orders.data.map((o) => [o.id, o]));
  const feeById = new Map(fees.data.map((f) => [f.id, f]));
  const rows = receipts.data.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
  const total = rows.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Online fee receipts issued by the payment gateway. Cash and cheque collections are recorded under Voucher / Counter Billing.
        </div>
      </div>

      <Card title={`Receipts (${rows.length}, total ${rupees(total)})`}>
        {rows.length === 0 ? <Empty>No receipts issued.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Receipt no</th><th>Student</th><th>Payment ref</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th>Mode</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const order = orderById.get(r.order_id);
                const fee = order ? feeById.get(order.fee_id) : undefined;
                return (
                  <tr key={r.id}>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.receipt_no}</td>
                    <td>{fee?.payload.studentName ?? fee?.student_id ?? '-'}</td>
                    <td className="muted" data-label="Payment ref">{r.payment_id}</td>
                    <td data-label="Date">{fmtDate(r.created_at)}</td>
                    <td data-label="Amount" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rupees(r.amount)}</td>
                    <td data-label="Mode"><Pill tone="ok">ONLINE</Pill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
