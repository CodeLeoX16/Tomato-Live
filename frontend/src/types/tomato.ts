export type RoleTab = "customer" | "restaurant" | "rider";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "READY"
  | "PICKED_UP"
  | "DELIVERED"
  | "CANCELLED";

export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface EvalRider {
  id: string;
  token: string;
  capacity: number;
  activeLoad?: number;
}

export interface EvalRestaurant {
  id: string;
  token: string;
}

export interface EvalCustomer {
  id: string;
  token: string;
}

export interface EvalActors {
  riders: EvalRider[];
  restaurants: EvalRestaurant[];
  customers: EvalCustomer[];
}

export interface OrderDTO {
  id: string;
  status: OrderStatus;
  paymentStatus?: PaymentStatus;
  total: number;
  restaurantId: string;
  customerId?: string;
  riderId?: string | null;
  dropoffLat: number;
  dropoffLng: number;
  etaMinutes?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface RiderOfferDTO {
  offer_id: string;
  order_id: string;
  status?: string;
  expires_at: string;
  distance_km?: number;
  pickup_lat?: number;
  pickup_lng?: number;
}

export interface TrackEvent {
  event?: string;
  orderId?: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  etaMinutes?: number | null;
  riderId?: string | null;
  riderLocation?: GeoPoint | null;
  lat?: number;
  lng?: number;
  timestamp?: string;
}

export interface SupportResponse {
  answer: string;
  delayClassification?: string;
}

export interface LogEntry {
  id: string;
  time: string;
  kind: "HTTP" | "SSE" | "INFO" | "ERROR";
  title: string;
  detail?: string;
}