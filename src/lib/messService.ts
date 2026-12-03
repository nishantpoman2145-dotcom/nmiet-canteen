import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { SEED_NMIET_CANTEEN } from '../data/seedMesses';
import {
  BookingItem,
  BookingRecord,
  BookingStatus,
  CanteenState,
  CrowdLevel,
  MealSlot,
  MenuCategory,
  MenuItem,
  MessStatus,
} from '../types/mess';

const CANTEENS_COLLECTION = 'canteens';
const NMIET_DOC_ID = 'nmiet-canteen';
const BOOKINGS_SUBCOLLECTION = 'bookings';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function formatFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  console.error('Firestore Error:', JSON.stringify({ error: rawMessage, operationType, path }));
  if (
    rawMessage.toLowerCase().includes('permission') ||
    rawMessage.toLowerCase().includes('insufficient')
  ) {
    return 'Firestore security rules denied access to "canteens/nmiet-canteen". Allow read/write on /canteens/{document=**} in your Firebase Console rules to sync live data.';
  }
  if (rawMessage.toLowerCase().includes('offline')) {
    return 'Unable to reach Firebase Firestore right now. Check your internet connection.';
  }
  return rawMessage;
}

function normalizeTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'seconds' in value) {
    const seconds = (value as { seconds: number }).seconds;
    return new Date(seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function normalizeCategory(cat: unknown): MenuCategory {
  if (cat === 'Breakfast & Snacks' || cat === 'Lunch' || cat === 'Dinner') {
    return cat;
  }
  return 'Lunch';
}

function mapDocToCanteen(id: string, data: Record<string, unknown>): CanteenState {
  const statusVal = String(data.status ?? MessStatus.OPEN);
  const validStatus = Object.values(MessStatus).includes(statusVal as MessStatus)
    ? (statusVal as MessStatus)
    : MessStatus.OPEN;

  const crowdVal = String(data.crowdLevel ?? CrowdLevel.LOW);
  const validCrowd = Object.values(CrowdLevel).includes(crowdVal as CrowdLevel)
    ? (crowdVal as CrowdLevel)
    : CrowdLevel.LOW;

  const rawItems = Array.isArray(data.menuItems) ? data.menuItems : [];
  const menuItems: MenuItem[] = rawItems.map((item, idx) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: String(obj.id ?? `item-${idx}`),
      name: String(obj.name ?? 'Menu Item'),
      price: Math.max(0, Number(obj.price ?? 0)),
      category: normalizeCategory(obj.category),
      available: obj.available !== false,
    };
  });

  return {
    id,
    name: String(data.name ?? SEED_NMIET_CANTEEN.name),
    location: String(data.location ?? SEED_NMIET_CANTEEN.location),
    status: validStatus,
    crowdLevel: validCrowd,
    availableSeats: Number(data.availableSeats ?? 0),
    totalSeats: Number(data.totalSeats ?? 60),
    thaliPrice: Number(data.thaliPrice ?? 70),
    timings: String(data.timings ?? SEED_NMIET_CANTEEN.timings),
    menuItems,
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

function mapDocToBooking(id: string, data: Record<string, unknown>): BookingRecord {
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: BookingItem[] = rawItems.map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      name: String(obj.name ?? ''),
      price: Number(obj.price ?? 0),
      qty: Number(obj.qty ?? 1),
    };
  });

  return {
    id,
    tokenCode: String(data.tokenCode ?? 'NM-000'),
    studentName: String(data.studentName ?? 'Student'),
    studentRollNo: String(data.studentRollNo ?? ''),
    mealSlot: (String(data.mealSlot ?? 'Lunch') as MealSlot) || 'Lunch',
    seatsBooked: Number(data.seatsBooked ?? 1),
    items,
    totalAmount: Number(data.totalAmount ?? 0),
    status: (String(data.status ?? 'Confirmed') as BookingStatus) || 'Confirmed',
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

let seedPromise: Promise<void> | null = null;

export async function ensureNmietSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const docRef = doc(db, CANTEENS_COLLECTION, NMIET_DOC_ID);
    try {
      await setDoc(
        docRef,
        {
          name: SEED_NMIET_CANTEEN.name,
          location: SEED_NMIET_CANTEEN.location,
          status: SEED_NMIET_CANTEEN.status,
          crowdLevel: SEED_NMIET_CANTEEN.crowdLevel,
          availableSeats: SEED_NMIET_CANTEEN.availableSeats,
          totalSeats: SEED_NMIET_CANTEEN.totalSeats,
          thaliPrice: SEED_NMIET_CANTEEN.thaliPrice,
          timings: SEED_NMIET_CANTEEN.timings,
          menuItems: SEED_NMIET_CANTEEN.menuItems,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      seedPromise = null;
      throw new Error(
        formatFirestoreError(error, OperationType.WRITE, `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}`)
      );
    }
  })();

  return seedPromise;
}

export function subscribeToNmietCanteen(
  onData: (canteen: CanteenState) => void,
  onError: (message: string) => void
): () => void {
  const docPath = `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}`;
  const docRef = doc(db, CANTEENS_COLLECTION, NMIET_DOC_ID);

  return onSnapshot(
    docRef,
    async (docSnap) => {
      if (!docSnap.exists()) {
        try {
          await ensureNmietSeeded();
        } catch (err) {
          onError(err instanceof Error ? err.message : 'Failed to initialize NMIET Canteen.');
        }
        return;
      }

      onData(mapDocToCanteen(docSnap.id, docSnap.data() as Record<string, unknown>));
    },
    (error) => {
      onError(formatFirestoreError(error, OperationType.GET, docPath));
    }
  );
}

export async function updateNmietCanteen(
  updates: Partial<Omit<CanteenState, 'id'>>
): Promise<void> {
  const docPath = `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}`;
  try {
    const docRef = doc(db, CANTEENS_COLLECTION, NMIET_DOC_ID);
    await updateDoc(docRef, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(formatFirestoreError(error, OperationType.UPDATE, docPath));
  }
}

export function subscribeToBookings(
  onData: (bookings: BookingRecord[]) => void,
  onError: (message: string) => void
): () => void {
  const path = `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}/${BOOKINGS_SUBCOLLECTION}`;
  const bookingsRef = collection(db, CANTEENS_COLLECTION, NMIET_DOC_ID, BOOKINGS_SUBCOLLECTION);
  const q = query(bookingsRef, orderBy('createdAt', 'desc'), limit(40));

  return onSnapshot(
    q,
    (snapshot) => {
      const records = snapshot.docs.map((d) =>
        mapDocToBooking(d.id, d.data() as Record<string, unknown>)
      );
      onData(records);
    },
    (error) => {
      onError(formatFirestoreError(error, OperationType.LIST, path));
    }
  );
}

export interface CreateBookingInput {
  studentName: string;
  studentRollNo: string;
  mealSlot: MealSlot;
  seatsBooked: number;
  items: BookingItem[];
  totalAmount: number;
}

export async function createStudentBooking(
  input: CreateBookingInput
): Promise<BookingRecord> {
  const canteenRef = doc(db, CANTEENS_COLLECTION, NMIET_DOC_ID);
  const bookingsRef = collection(db, CANTEENS_COLLECTION, NMIET_DOC_ID, BOOKINGS_SUBCOLLECTION);
  const path = `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}/${BOOKINGS_SUBCOLLECTION}`;

  const tokenCode = `NM-${Math.floor(100 + Math.random() * 900)}`;

  try {
    await runTransaction(db, async (transaction) => {
      const canteenSnap = await transaction.get(canteenRef);
      if (canteenSnap.exists()) {
        const data = canteenSnap.data();
        const currentSeats = Number(data.availableSeats ?? 0);
        const totalSeats = Number(data.totalSeats ?? 60);
        const nextSeats = Math.max(0, currentSeats - input.seatsBooked);

        let nextCrowd = data.crowdLevel as CrowdLevel;
        if (nextSeats <= Math.max(4, Math.round(totalSeats * 0.1))) {
          nextCrowd = CrowdLevel.FULL;
        } else if (nextSeats <= Math.round(totalSeats * 0.45)) {
          nextCrowd = CrowdLevel.MEDIUM;
        }

        transaction.update(canteenRef, {
          availableSeats: nextSeats,
          crowdLevel: nextCrowd,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const docRef = await addDoc(bookingsRef, {
      tokenCode,
      studentName: input.studentName.trim(),
      studentRollNo: input.studentRollNo.trim(),
      mealSlot: input.mealSlot,
      seatsBooked: input.seatsBooked,
      items: input.items,
      totalAmount: input.totalAmount,
      status: 'Confirmed' as BookingStatus,
      createdAt: serverTimestamp(),
    });

    return {
      id: docRef.id,
      tokenCode,
      studentName: input.studentName.trim(),
      studentRollNo: input.studentRollNo.trim(),
      mealSlot: input.mealSlot,
      seatsBooked: input.seatsBooked,
      items: input.items,
      totalAmount: input.totalAmount,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    throw new Error(formatFirestoreError(error, OperationType.CREATE, path));
  }
}

export async function updateBookingStatus(
  booking: BookingRecord,
  nextStatus: BookingStatus
): Promise<void> {
  const canteenRef = doc(db, CANTEENS_COLLECTION, NMIET_DOC_ID);
  const bookingRef = doc(
    db,
    CANTEENS_COLLECTION,
    NMIET_DOC_ID,
    BOOKINGS_SUBCOLLECTION,
    booking.id
  );
  const path = `${CANTEENS_COLLECTION}/${NMIET_DOC_ID}/${BOOKINGS_SUBCOLLECTION}/${booking.id}`;

  try {
    await runTransaction(db, async (transaction) => {
      const canteenSnap = await transaction.get(canteenRef);
      transaction.update(bookingRef, { status: nextStatus });

      const wasOccupying =
        booking.status === 'Confirmed' || booking.status === 'Ready';
      const freesSeats =
        nextStatus === 'Cancelled' || nextStatus === 'Served';

      if (wasOccupying && freesSeats && canteenSnap.exists()) {
        const data = canteenSnap.data();
        const currentSeats = Number(data.availableSeats ?? 0);
        const totalSeats = Number(data.totalSeats ?? 60);
        const restoredSeats = Math.min(totalSeats, currentSeats + booking.seatsBooked);
        transaction.update(canteenRef, {
          availableSeats: restoredSeats,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    throw new Error(formatFirestoreError(error, OperationType.UPDATE, path));
  }
}
