export enum MessStatus {
  OPEN = 'Open',
  CROWDED = 'Crowded',
  FINISHING_SOON = 'Food Finishing Soon',
  CLOSED = 'Closed',
}

export enum CrowdLevel {
  LOW = 'Low',
  MEDIUM = 'Medium',
  FULL = 'Full',
}

export type MenuCategory = 'Breakfast & Snacks' | 'Lunch' | 'Dinner';

export type MealSlot = 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner';

export type BookingStatus = 'Confirmed' | 'Ready' | 'Served' | 'Cancelled';

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  category: MenuCategory;
  available: boolean;
}

export interface CanteenState {
  id: string;
  name: string;
  location: string;
  status: MessStatus;
  crowdLevel: CrowdLevel;
  availableSeats: number;
  totalSeats: number;
  thaliPrice: number;
  timings: string;
  menuItems: MenuItem[];
  updatedAt?: string;
}

export interface BookingItem {
  name: string;
  price: number;
  qty: number;
}

export interface BookingRecord {
  id: string;
  tokenCode: string;
  studentName: string;
  studentRollNo: string;
  mealSlot: MealSlot;
  seatsBooked: number;
  items: BookingItem[];
  totalAmount: number;
  status: BookingStatus;
  createdAt: string;
}

export interface MealFinderRecommendation {
  headline: string;
  reason: string;
  recommendedItems: { name: string; price: number; category: MenuCategory }[];
  totalEstimatedCost: number;
  crowdNote: string;
}

export interface ScannedMenuResult {
  items: { name: string; price: number; category: MenuCategory }[];
  detectedThaliPrice: number | null;
  boardNotes: string;
}
