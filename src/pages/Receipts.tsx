import { useAuth } from '../auth';
import * as api from '../api';
import type { FeeReceipt } from '../types';
import { Card, Empty, ErrorBox, Pager, Pill, Spinner, rupees, useAsync } from '../components/ui';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;

function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Receipts() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const list = usePaged<FeeReceipt>((page, search) => api.listPage<FeeReceipt>('fee_payment_receipts', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['receipt_no', 'payment_id'], order: { column: 'created_at', ascending: false },
  }), [ctx.schoolId, ctx.sessionId], PAGE);
  const totals = useAsync(() => api.receiptTotals(), [ctx.schoolId, ctx.sessionId]);
  // Only the orders and fee records behind the visible page are fetched.
  const joined = useAsync(async () => {
    const orders = await api.listRazorpayOrdersByIds(ctx, list.rows.map((r) => r.order_id));
    const fees = await api.listFeeRecordsByIds(ctx, orders.map((o) => o.fee_id));
    return { orders: new Map(orders.map((o) => [o.id, o])), fees: new Map(fees.map((f) => [f.id, f])) };
  }, [list.data]);

  if (list.loading && !list.data) return <Spinner />;
  if (list.error && !list.data) return <ErrorBox message={list.error} />;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Online fee receipts issued by the payment gateway. Cash and cheque collections are recorded under Voucher / Counter Billing.
        </div>
        <div className="spacer" />
        <label className="field inline"><span>Search</span><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Receipt or payment reference" /></label>
      </div>
      {joined.error && <ErrorBox message={`Student names unavailable: ${joined.error}`} />}

      <Card title={`Receipts (${list.total}${totals.data ? `, total ${rupees(totals.data.amount)}` : ''})`}>
        {list.rows.length === 0 ? <Empty>No receipts match.</Empty> : (
          <>
            <table className="data stack-mobile">
              <thead><tr><th>Receipt no</th><th>Student</th><th>Payment ref</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th>Mode</th></tr></thead>
              <tbody>
                {list.rows.map((r) => {
                  const order = joined.data?.orders.get(r.order_id);
                  const fee = order ? joined.data?.fees.get(order.fee_id) : undefined;
                  return (
                    <tr key={r.id}>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.receipt_no}</td>
                      <td>{fee?.payload.studentName ?? fee?.student_id ?? (joined.loading ? '…' : '-')}</td>
                      <td className="muted" data-label="Payment ref">{r.payment_id}</td>
                      <td data-label="Date">{fmtDate(r.created_at)}</td>
                      <td data-label="Amount" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rupees(r.amount)}</td>
                      <td data-label="Mode"><Pill tone="ok">ONLINE</Pill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
