import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, listClients } from '../services/lprService';

export default function Dashboard() {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  useEffect(() => {
    let active = true;
    listClients()
      .then((data) => {
        if (active) setClients(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Failed to load client records.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const total = clients.length;
    const pending = clients.filter((c) => String(c.status).toLowerCase() === 'pending').length;
    const complete = clients.filter((c) => String(c.status).toLowerCase() === 'complete').length;
    const thisMonth = clients.filter((c) => {
      if (!c.createdAt) return false;
      const d = new Date(c.createdAt);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    }).length;

    return { total, pending, complete, thisMonth };
  }, [clients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      const statusMatch =
        statusFilter === 'All' ||
        String(c.status || 'draft').toLowerCase() === statusFilter.toLowerCase();
      if (!statusMatch) return false;

      if (!q) return true;
      const id = String(c.clientId || c.id || '').toLowerCase();
      const name = String(c.fullName || c.clientName || '').toLowerCase();
      const nic = String(c.nic || '').toLowerCase();
      return id.includes(q) || name.includes(q) || nic.includes(q);
    });
  }, [clients, search, statusFilter]);

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50 m-0">Client LPR Dashboard</h1>
          <p className="text-sm mt-1 mb-0" style={{ color: 'var(--muted)' }}>
            Manage Loan Purpose Reports, track status, and inspect client dossiers.
          </p>
        </div>
        <button
          type="button"
          className="btn-gold"
          onClick={() => navigate('/client/new')}
        >
          + New Client
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass" style={{ padding: '1.25rem 1.4rem' }}>
          <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            Total Clients
          </div>
          <div className="text-3xl font-bold mt-1.5" style={{ color: 'var(--text)' }}>
            {stats.total}
          </div>
          <div className="text-xs mt-2" style={{ color: 'var(--cyan)' }}>
            All recorded LPRs
          </div>
        </div>

        <div className="glass" style={{ padding: '1.25rem 1.4rem' }}>
          <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            Pending
          </div>
          <div className="text-3xl font-bold mt-1.5 text-amber-400">
            {stats.pending}
          </div>
          <div className="mt-2">
            <StatusBadge status="pending" />
          </div>
        </div>

        <div className="glass" style={{ padding: '1.25rem 1.4rem' }}>
          <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            Complete
          </div>
          <div className="text-3xl font-bold mt-1.5" style={{ color: 'var(--emerald)' }}>
            {stats.complete}
          </div>
          <div className="mt-2">
            <StatusBadge status="complete" />
          </div>
        </div>

        <div className="glass" style={{ padding: '1.25rem 1.4rem' }}>
          <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            This Month
          </div>
          <div className="text-3xl font-bold mt-1.5" style={{ color: 'var(--gold)' }}>
            {stats.thisMonth}
          </div>
          <div className="text-xs mt-2" style={{ color: 'var(--muted)' }}>
            Created this month
          </div>
        </div>
      </div>

      {/* Filter & Table */}
      <div className="glass space-y-5">
        {error && (
          <div className="text-sm text-red-400">{error}</div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[240px] max-w-md">
            <input
              type="search"
              placeholder="Search by name, NIC, or Client ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['All', 'Pending', 'Complete'].map((status) => (
              <button
                key={status}
                type="button"
                className={
                  statusFilter === status
                    ? 'btn-gold py-2 px-3.5 text-xs'
                    : 'btn py-2 px-3.5 text-xs'
                }
                onClick={() => setStatusFilter(status)}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm" style={{ color: 'var(--muted)' }}>
            Loading client records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="text-sm" style={{ color: 'var(--muted)' }}>
              No matching client LPR records found.
            </div>
            <button
              type="button"
              className="btn-green text-sm"
              onClick={() => navigate('/client/new')}
            >
              + New Client
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr
                  className="text-xs uppercase tracking-wider"
                  style={{
                    borderBottom: '1px solid var(--line)',
                    color: 'var(--muted)',
                  }}
                >
                  <th className="py-3 pr-4">Client ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">NIC</th>
                  <th className="py-3 px-4">Loan Type</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 pl-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client) => {
                  const id = client.clientId || client.id;
                  const name = client.fullName || client.clientName || 'Unnamed Client';
                  const amount =
                    client.loanAmount ?? client.loanRequested ?? client.requestedAmount ?? 0;

                  return (
                    <tr
                      key={client.id}
                      onClick={() => navigate(`/client/${client.id}`)}
                      className="cursor-pointer transition-colors hover:bg-slate-800/35"
                      style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.1)' }}
                    >
                      <td className="py-3.5 pr-4 font-semibold" style={{ color: 'var(--gold)' }}>
                        {id}
                      </td>
                      <td className="py-3.5 px-4 font-medium" style={{ color: 'var(--text)' }}>
                        {name}
                      </td>
                      <td className="py-3.5 px-4" style={{ color: 'var(--muted)' }}>
                        {client.nic || '—'}
                      </td>
                      <td className="py-3.5 px-4" style={{ color: 'var(--text)' }}>
                        {client.loanType || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-semibold" style={{ color: 'var(--emerald)' }}>
                        {formatCurrency(amount, 'LKR')}
                      </td>
                      <td className="py-3.5 pl-4">
                        <StatusBadge status={client.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}