export interface Address {
  id: number;
  label: string;
  line1: string;
  city: string;
  pincode: string | null;
  lat: number;
  lng: number;
  is_default: boolean;
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  default_budget: number | null;
  is_eval_user: boolean;
  addresses: Address[];
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  estimated_eta_minutes: number;
  travel_minutes: number;
  prompt_injection_detected?: boolean;
  security_warning?: string;
  description: string;
  avg_dish_price?: number;
  eligible_dish_count?: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  allergens_verified: boolean;
  price: number;
  prep_minutes: number;
  travel_minutes: number;
  distance_km: number;
  eta_minutes: number;
  rating: number;
  restaurant_is_open: boolean;
  eligible_for_user: boolean;
  diet_compatible: boolean;
  allergen_safe: boolean;
  conflicting_allergens: string[];
  ineligible_reasons?: string[];
  estimated_single_item_total?: number;
  match_reason?: string;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
}

export interface Charges {
  items_subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  gst: number;
  grand_total: number;
  currency: string;
}

export interface EtaInfo {
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
}

export interface CartState {
  ok: boolean;
  cart_id: number;
  cart_version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
    prompt_injection_detected?: boolean;
  } | null;
  address: {
    id: number;
    label: string;
    line1: string;
    city: string;
    lat: number;
    lng: number;
  };
  items: CartItem[];
  item_count: number;
  charges: Charges;
  eta: EtaInfo | null;
  budget: {
    user_default_budget: number | null;
    budget_exceeded: boolean;
    overage_inr: number;
  };
  requires_high_value_approval: boolean;
  high_value_threshold_inr: number;
  issues: { code: string; message: string; dish_id?: string }[];
}

export interface OrderPreview extends CartState {
  confirmation_id: string;
  expires_at: string;
  requires_explicit_confirmation: boolean;
  warnings: string[];
  message: string;
}

export interface OrderTimelineEvent {
  status: string;
  note: string;
  timestamp: string;
}

export interface Order {
  id: string;
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  cancellable: boolean;
  charges: Charges;
  eta: EtaInfo;
  delivery_address: {
    label: string;
    line1: string;
    city: string;
  };
  high_value_confirmed: boolean;
  cancellation_reason: string | null;
  items: {
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  timeline: OrderTimelineEvent[];
  created_at: string;
  updated_at: string;
}

export interface AgentStep {
  step: number;
  label: string;
  status: string;
}

export interface ToolTraceEntry {
  tool: string;
  description?: string;
  args: Record<string, unknown>;
  ok: boolean;
  latency_ms: number;
  summary: string;
  error_code?: string;
  error_details?: Record<string, unknown> | null;
}

export interface ActiveConstraints {
  diet: string;
  city: string;
  allergens: string[];
  cuisine?: string;
  food_category?: string;
  max_total?: number;
  min_spice?: number;
  max_spice?: number;
  max_eta_minutes?: number;
  special_instructions?: string;
}

export interface PersonalizationContext {
  has_history: boolean;
  order_count: number;
  favorite_cuisine: string | null;
  usual_order: {
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    last_unit_price: number;
  } | null;
  time_of_day: string;
  suggested_meal: string;
  greeting: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
  agent_steps?: AgentStep[];
  tool_trace?: ToolTraceEntry[];
  cards?: {
    restaurants?: Restaurant[];
    dishes?: Dish[];
    blocked_dishes?: Dish[];
  };
  suggestions?: string[];
  preview?: OrderPreview | null;
  high_value_stage?: number;
  order?: Order | null;
  provider?: string;
  model?: string;
  latency_ms?: number;
  security_alerts?: string[];
  streaming?: boolean;
}
