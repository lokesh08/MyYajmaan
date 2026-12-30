import { useEffect, useState } from "react";

import { getUserStatusCounts, getUsersExportUrl, listUsers } from "../../services/adminApi";
import UsersTable from "../../components/admin/UsersTable";
import UserViewModal from "../../components/admin/UserViewModal";
import UserEditModal from "../../components/admin/UserEditModal";
import Pagination from "../../components/common/Pagination";
import { useTableSort } from "../../components/common/SortableTh";

const TABS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "inactive", label: "Inactive" },
  { key: "blocked", label: "Blocked" },
];

const PAGE_SIZE = 10;

export default function AdminUsersPage() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  // Column sort (server-side, so it covers every page); a new sort starts at page 1.
  const { sort, onSort } = useTableSort(undefined, () => setPage(1));
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, active: 0, inactive: 0, blocked: 0 });
  const [loading, setLoading] = useState(false);
  const [viewUserId, setViewUserId] = useState(null);
  const [editUser, setEditUser] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [tab, debouncedSearch]);

  useEffect(() => {
    setLoading(true);
    listUsers({ status: tab, search: debouncedSearch, page, pageSize: PAGE_SIZE, sort })
      .then((data) => {
        setUsers(data?.items || []);
        setTotal(data?.total || 0);
      })
      .catch(() => {
        setUsers([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [tab, debouncedSearch, page, refreshKey, sort]);

  useEffect(() => {
    getUserStatusCounts(debouncedSearch).then(setCounts).catch(() => {});
  }, [debouncedSearch, refreshKey]);


  function handleUpdated() {
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 rounded-full border border-amber-100 bg-white p-1">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                tab === item.key ? "bg-maroon text-white" : "text-slate-600 hover:bg-amber-50"
              }`}
            >
              {item.label} ({counts[item.key] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, email or phone"
            className="w-64 rounded-full border border-amber-200 px-4 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
          />
          <a
            href={getUsersExportUrl({ status: tab, search: debouncedSearch })}
            className="interactive-button rounded-full border border-amber-200 px-4 py-2 text-sm font-semibold text-maroon hover:bg-amber-50"
          >
            Export
          </a>
        </div>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading users...</p>
      ) : (
        <UsersTable
          sort={sort}
          onSort={onSort} users={users} onView={(user) => setViewUserId(user.id)} onEdit={(user) => setEditUser(user)} />
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="users" />

      <UserViewModal userId={viewUserId} open={Boolean(viewUserId)} onClose={() => setViewUserId(null)} />
      <UserEditModal user={editUser} open={Boolean(editUser)} onClose={() => setEditUser(null)} onUpdated={handleUpdated} />
    </div>
  );
}
