import { Link, useSearchParams } from 'react-router-dom';
import { DIRECTORY } from '../modules';
import { Pill } from '../components/ui';

export default function Modules() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const lq = q.trim().toLowerCase();
  const entries = lq ? DIRECTORY.filter((m) => m.name.toLowerCase().includes(lq)) : DIRECTORY;

  return (
    <div className="dir">
      <div className="dir-tools">
        <input
          className="dir-search"
          placeholder="Search modules..."
          value={q}
          onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
        />
        <span className="dir-note">
          The panel's module directory, structured like the reference ERP. Every entry is in scope: modules marked Not built yet are included but not operational. Open links lead to prototype screens running on sample data.
        </span>
      </div>
      <section className="area-sec">
        <div className="area-grid">
          {entries.map((m) => (
            m.route ? (
              <Link className="mod" to={m.route} key={m.name}>
                <div className="grow">
                  <div className="mod-name">{m.name}</div>
                </div>
                <span className="p-open">Open <span className="arr">→</span></span>
              </Link>
            ) : (
              <div className="mod soon" key={m.name}>
                <div className="grow">
                  <div className="mod-name">{m.name} <Pill tone="neutral">Not built yet</Pill></div>
                </div>
              </div>
            )
          ))}
        </div>
        {entries.length === 0 && <div className="dir-empty">No modules match this search.</div>}
      </section>
    </div>
  );
}
