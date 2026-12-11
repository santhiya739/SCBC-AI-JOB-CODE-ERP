import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { generateClientId } from '../utils/idGenerator';
import { db, ensureAnonymousAuth, isFirebaseConfigured } from './firebase';

const STORAGE_KEY = 'lpr_system_clients_v1';
const COUNTER_KEY = 'lpr_system_client_counter_v1';
const COLLECTION_NAME = 'clients';

function readLocalClients() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    if (!localStorage.getItem(COUNTER_KEY)) {
      localStorage.setItem(COUNTER_KEY, '1000');
    }
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalClients(clients) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
}

function normalizeTimestamp(val) {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  return new Date().toISOString();
}

function normalizeClientDoc(id, data = {}) {
  return {
    ...data,
    id,
    clientId: data.clientId || id,
    clientName: data.fullName || data.clientName || id,
    requestedAmount: Number(data.loanRequested ?? data.loanAmount ?? data.requestedAmount) || 0,
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export async function createClient(data = {}) {
  try {
    const clientId = data.clientId || (await generateClientId());
    const now = new Date().toISOString();
    const record = normalizeClientDoc(clientId, {
      ...data,
      clientId,
      createdAt: data.createdAt || now,
      updatedAt: now,
    });

    if (!isFirebaseConfigured) {
      const clients = readLocalClients().filter((c) => c.id !== clientId);
      writeLocalClients([record, ...clients]);
      return record;
    }

    await ensureAnonymousAuth();
    const docRef = doc(db, COLLECTION_NAME, clientId);
    await setDoc(docRef, {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    throw new Error(`Failed to create client: ${err?.message || 'Unknown error'}`);
  }
}

export async function getClients() {
  try {
    if (!isFirebaseConfigured) {
      return readLocalClients().sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    }

    await ensureAnonymousAuth();
    const q = query(collection(db, COLLECTION_NAME), orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((snap) => normalizeClientDoc(snap.id, snap.data()));
  } catch (err) {
    throw new Error(`Failed to fetch clients: ${err?.message || 'Unknown error'}`);
  }
}

export async function getClient(id) {
  try {
    if (!id) return null;
    if (!isFirebaseConfigured) {
      const clients = readLocalClients();
      return clients.find((c) => c.id === id) || null;
    }

    await ensureAnonymousAuth();
    const docRef = doc(db, COLLECTION_NAME, id);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return normalizeClientDoc(snap.id, snap.data());
  } catch (err) {
    throw new Error(`Failed to fetch client ${id}: ${err?.message || 'Unknown error'}`);
  }
}

export async function updateClient(id, data = {}) {
  try {
    const now = new Date().toISOString();
    if (!isFirebaseConfigured) {
      const clients = readLocalClients();
      const exists = clients.some((c) => c.id === id);
      const existing = clients.find((c) => c.id === id) || {};
      const merged = normalizeClientDoc(id, {
        ...existing,
        ...data,
        clientId: id,
        createdAt: existing.createdAt || data.createdAt || now,
        updatedAt: now,
      });
      const updatedList = exists
        ? clients.map((c) => (c.id === id ? merged : c))
        : [merged, ...clients];
      writeLocalClients(updatedList);
      return merged;
    }

    await ensureAnonymousAuth();
    const docRef = doc(db, COLLECTION_NAME, id);
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      const created = normalizeClientDoc(id, { ...data, clientId: id });
      await setDoc(docRef, {
        ...created,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return created;
    }

    await updateDoc(docRef, {
      ...data,
      clientId: id,
      clientName: data.fullName || data.clientName || snap.data().clientName || id,
      updatedAt: serverTimestamp(),
    });
    return getClient(id);
  } catch (err) {
    throw new Error(`Failed to update client ${id}: ${err?.message || 'Unknown error'}`);
  }
}

export async function deleteClient(id) {
  try {
    if (!isFirebaseConfigured) {
      const filtered = readLocalClients().filter((c) => c.id !== id);
      writeLocalClients(filtered);
      return true;
    }

    await ensureAnonymousAuth();
    await deleteDoc(doc(db, COLLECTION_NAME, id));
    return true;
  } catch (err) {
    throw new Error(`Failed to delete client ${id}: ${err?.message || 'Unknown error'}`);
  }
}