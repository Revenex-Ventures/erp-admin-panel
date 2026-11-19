import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, rupees, useAsync } from '../components/ui';

export default function Transport() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(() => api.listTransportRoutes(ctx), [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load transport routes'} />;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Bus routes and driver details as shown in the app. Route assignment for students is not part of the app yet.
        </div>
      </div>

      <Card title={`Routes (${data.length})`}>
        {data.length === 0 ? <Empty>No transport routes defined.</Empty> : (
          <table className="data">
            <thead><tr><th>Route</th><th>Vehicle</th><th>Driver</th><th>Stops</th><th>Pickup</th><th style={{ textAlign: 'right' }}>Seats used</th><th style={{ textAlign: 'right' }}>Fare / month</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td>{r.payload.routeNumber ?? r.id} · {r.payload.routeName ?? ''}</td>
                  <td className="muted">{r.payload.vehicleNumber ?? '-'}</td>
                  <td>
                    <div>{r.payload.driverName ?? '-'}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{r.payload.driverPhone ?? ''}</div>
                  </td>
                  <td className="muted">{(r.payload.stops ?? []).join(' → ') || '-'}</td>
                  <td>{r.payload.pickupStartTime ?? '-'}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.payload.assignedStudents ?? 0}/{r.payload.totalCapacity ?? '-'}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.payload.monthlyFare != null ? rupees(r.payload.monthlyFare) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
