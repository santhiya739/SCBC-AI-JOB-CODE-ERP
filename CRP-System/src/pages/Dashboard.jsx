import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";

import Layout from "../components/Layout.jsx";
import { db } from "../firebase.js";

import {
  isFirebaseConfigured,
  clearLastRegistrationId,
  loadLocalRegistrations,
  removeLocalRegistration,
  saveLocalRegistration,
  withTimeout,
} from "../utils/firestoreSync.js";

const STATUS_BADGE_MAP = {
  draft: { className: "badge muted", label: "Draft" },
  pending: { className: "badge warn", label: "Pending" },
  submitted: { className: "badge cyan", label: "Submitted" },
};

function generateHexSuffix() {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(3);
    crypto.getRandomValues(bytes);

    return Array.from(bytes, (b) =>
      b.toString(16).padStart(2, "0")
    )
      .join("")
      .toUpperCase();
  }

  return Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, "0")
    .toUpperCase();
}

function formatDate(createdAt) {
  if (!createdAt) return "—";

  const date =
    typeof createdAt.toDate === "function"
      ? createdAt.toDate()
      : new Date(createdAt);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString();
}

function getCreatedMillis(createdAt) {
  if (!createdAt) return 0;

  if (typeof createdAt.toMillis === "function") {
    return createdAt.toMillis();
  }

  const ms = new Date(createdAt).getTime();

  return Number.isNaN(ms) ? 0 : ms;
}

function renderStatusBadge(status) {
  const normalized = (status || "draft").toLowerCase();

  const badge = STATUS_BADGE_MAP[normalized] || {
    className: "badge muted",
    label: status || "Draft",
  };

  return (
    <span className={badge.className}>
      {badge.label}
    </span>
  );
}

function getSortedLocalRows() {
  const rows = Object.entries(loadLocalRegistrations()).map(
    ([id, item]) => ({
      ...item,
      id: item.id || id,
    })
  );

  rows.sort(
    (a, b) =>
      getCreatedMillis(b.createdAt) -
      getCreatedMillis(a.createdAt)
  );

  return rows;
}

// Cloud records take priority.
// Local-only records are also displayed.
function mergeRegistrationRows(cloudRows) {
  const records = new Map();

  cloudRows.forEach((item) => {
    records.set(item.id, item);
  });

  getSortedLocalRows().forEach((item) => {
    if (!records.has(item.id)) {
      records.set(item.id, item);
    }
  });

  return Array.from(records.values()).sort(
    (a, b) =>
      getCreatedMillis(b.createdAt) -
      getCreatedMillis(a.createdAt)
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();

  const firebaseReady = isFirebaseConfigured() && Boolean(db);

  const [registrations, setRegistrations] = useState(() =>
    getSortedLocalRows()
  );

  const [loading, setLoading] = useState(firebaseReady);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState(
    () => location.state?.flash || ""
  );

  useEffect(() => {
    if (location.state?.flash) {
      navigate(location.pathname, {
        replace: true,
        state: {},
      });
    }
  }, [location.pathname, location.state, navigate]);

  // Load registrations from Firestore.
  useEffect(() => {
    if (!firebaseReady) {
      setRegistrations(getSortedLocalRows());
      setLoading(false);
      return undefined;
    }

    let active = true;

    const fallbackTimer = setTimeout(() => {
      if (!active) return;

      setRegistrations((current) => {
        if (current.length > 0) return current;
        return getSortedLocalRows();
      });

      setLoading(false);
    }, 10000);

    const unsubscribe = onSnapshot(
      collection(db, "registrations"),

      (snapshot) => {
        if (!active) return;

        clearTimeout(fallbackTimer);

        const cloudRows = snapshot.docs.map((document) => ({
          id: document.id,
          ...document.data(),
        }));

        const mergedRows = mergeRegistrationRows(cloudRows);

        setRegistrations(mergedRows);
        setLoading(false);
        setError("");
      },

      (err) => {
        if (!active) return;

        clearTimeout(fallbackTimer);

        console.error(
          "Dashboard Firestore loading error:",
          err
        );

        setRegistrations(getSortedLocalRows());

        setError(
          err?.message ||
            "Unable to connect to Firebase. Showing locally saved records."
        );

        setLoading(false);
      }
    );

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, [firebaseReady]);

  // Dashboard statistics.
  const stats = useMemo(() => {
    return registrations.reduce(
      (acc, item) => {
        const status = (item.status || "draft").toLowerCase();

        acc.total += 1;

        if (status === "pending") {
          acc.pending += 1;
        } else if (status === "submitted") {
          acc.submitted += 1;
        } else if (status === "draft") {
          acc.draft += 1;
        }

        return acc;
      },
      {
        total: 0,
        pending: 0,
        draft: 0,
        submitted: 0,
      }
    );
  }, [registrations]);

  // Delete registration.
  async function handleDelete(item) {
    const label = item.refNo || item.id;

    if (
      !window.confirm(
        `Delete registration ${label}? This cannot be undone.`
      )
    ) {
      return;
    }

    setError("");

    try {
      if (
        firebaseReady &&
        !String(item.id).startsWith("local-")
      ) {
        await withTimeout(
          deleteDoc(doc(db, "registrations", item.id)),
          15000,
          "Delete timed out. Please try again."
        );
      }

      removeLocalRegistration(item.id);
      clearLastRegistrationId(item.id);

      setRegistrations((previous) =>
        previous.filter((registration) => registration.id !== item.id)
      );

      setFlash(`Registration ${label} deleted.`);
    } catch (err) {
      console.error("Registration deletion failed:", err);

      setError(
        err?.message ||
          "Failed to delete registration."
      );
    }
  }

  // Create a new registration.
  async function handleNewRegistration() {
    if (creating) return;

    setCreating(true);
    setError("");

    const refNo = `QCRP-2026-${generateHexSuffix()}`;

    try {
      // Local-only mode.
      if (!firebaseReady) {
        const localId = `local-${generateHexSuffix()}`;

        saveLocalRegistration(localId, {
          refNo,
          status: "draft",
          createdAt: Date.now(),
          formData: {},
          documents: {},
        });

        navigate(`/register/${localId}`);
        return;
      }

      // Firebase mode.
      const docRef = await withTimeout(
        addDoc(collection(db, "registrations"), {
          refNo,
          status: "draft",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          formData: {},
          documents: {},
        }),
        15000,
        "Creating registration timed out. Please check your Firebase connection before trying again."
      );

      navigate(`/register/${docRef.id}`);
    } catch (err) {
      console.error(
        "New registration creation failed:",
        err
      );

      // Fallback to local draft if Firestore write times out.
      const fallbackId = `local-${generateHexSuffix()}`;

      saveLocalRegistration(fallbackId, {
        refNo,
        status: "draft",
        createdAt: Date.now(),
        formData: {},
        documents: {},
      });

      navigate(`/register/${fallbackId}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <Layout activeItem="dashboard">
      {flash && (
        <div className="flash-wrap">
          <div className="flash success">
            <span>{flash}</span>

            <button
              type="button"
              onClick={() => setFlash("")}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="page-heading">
        <div>
          <h2>Registrations Dashboard</h2>

          <p className="muted">
            Monitor company registration filings and start new applications.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-gold"
          onClick={handleNewRegistration}
          disabled={creating}
        >
          {creating
            ? "Creating..."
            : "New Registration"}
        </button>
      </div>

      {error && (
        <div className="notice">
          {error}
        </div>
      )}

      <section className="stats-grid">
        <div className="stat-card">
          <div className="stat">{stats.total}</div>
          <small className="muted">Total</small>
        </div>

        <div className="stat-card">
          <div className="stat">{stats.pending}</div>
          <small className="muted">Pending</small>
        </div>

        <div className="stat-card">
          <div className="stat">{stats.draft}</div>
          <small className="muted">Draft</small>
        </div>

        <div className="stat-card">
          <div className="stat">{stats.submitted}</div>
          <small className="muted">Submitted</small>
        </div>
      </section>

      <section className="panel-card">
        <div className="row between">
          <h3>Company Registrations</h3>

          <span className="badge muted">
            {registrations.length} records
          </span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>RefNo</th>
                <th>Company</th>
                <th>Type</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="muted">
                    Loading registrations...
                  </td>
                </tr>
              ) : registrations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No registrations found. Click “New Registration” to begin.
                  </td>
                </tr>
              ) : (
                registrations.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() =>
                      navigate(`/register/${item.id}`)
                    }
                  >
                    <td>{item.refNo || item.id}</td>

                    <td>
                      {item.companyName ||
                        item.formData?.companyName ||
                        "—"}
                    </td>

                    <td>
                      {item.companyType ||
                        item.formData?.companyType ||
                        "—"}
                    </td>

                    <td>
                      {renderStatusBadge(item.status)}
                    </td>

                    <td>
                      {formatDate(item.createdAt)}
                    </td>

                    <td>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/register/${item.id}`);
                          }}
                        >
                          Open
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/review/${item.id}`);
                          }}
                        >
                          Review
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleDelete(item);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </Layout>
  );
}