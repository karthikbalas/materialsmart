-- MaterialsCart schema (PostgreSQL 14+).
-- Audit columns (created_at, updated_at, created_by, updated_by) are added to every table at the end.

CREATE SEQUENCE order_number_seq START 10001;
CREATE SEQUENCE quotation_number_seq START 2001;

-- ---------- Identity & RBAC ----------
CREATE TABLE roles (
  id VARCHAR(32) PRIMARY KEY,
  description TEXT NOT NULL DEFAULT ''
);
CREATE TABLE permissions (
  id VARCHAR(64) PRIMARY KEY,
  description TEXT NOT NULL DEFAULT ''
);
CREATE TABLE role_permissions (
  role_id VARCHAR(32) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id VARCHAR(64) NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE INDEX idx_role_permissions_perm ON role_permissions(permission_id);

CREATE TABLE locations (
  id VARCHAR(64) PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  distance_km NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (distance_km >= 0)
);

CREATE TABLE suppliers (
  id VARCHAR(64) PRIMARY KEY,
  name TEXT NOT NULL,
  owned BOOLEAN NOT NULL DEFAULT FALSE,
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  gstin VARCHAR(20) NOT NULL DEFAULT '',
  pan VARCHAR(20) NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','verified','rejected','suspended')),
  verification_note TEXT NOT NULL DEFAULT '',
  documents JSONB NOT NULL DEFAULT '[]',
  commission_rate NUMERIC(6,2) NOT NULL DEFAULT 6 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  rating NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (rating >= 0 AND rating <= 5),
  service_areas JSONB NOT NULL DEFAULT '[]',
  cod_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  base_charge NUMERIC(12,2) NOT NULL DEFAULT 350 CHECK (base_charge >= 0),
  per_km NUMERIC(12,2) NOT NULL DEFAULT 22 CHECK (per_km >= 0),
  per_tonne NUMERIC(12,2) NOT NULL DEFAULT 120 CHECK (per_tonne >= 0),
  per_cubic_metre NUMERIC(12,2) NOT NULL DEFAULT 60 CHECK (per_cubic_metre >= 0),
  free_above NUMERIC(14,2) CHECK (free_above >= 0),
  dispatch_days INT NOT NULL DEFAULT 2 CHECK (dispatch_days >= 0)
);
CREATE INDEX idx_suppliers_status ON suppliers(status);
CREATE INDEX idx_suppliers_areas ON suppliers USING GIN (service_areas);

CREATE TABLE users (
  id VARCHAR(64) PRIMARY KEY,
  name TEXT NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  password_hash TEXT,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  supplier_id VARCHAR(64) REFERENCES suppliers(id) ON DELETE SET NULL,
  company TEXT,
  gstin VARCHAR(20),
  token_version INT NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX uq_users_email ON users(lower(email));
CREATE UNIQUE INDEX uq_users_phone ON users(phone);
CREATE INDEX idx_users_supplier ON users(supplier_id);

CREATE TABLE user_roles (
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id VARCHAR(32) NOT NULL REFERENCES roles(id),
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX idx_user_roles_role ON user_roles(role_id);

CREATE TABLE customers (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  customer_type VARCHAR(16) NOT NULL DEFAULT 'customer' CHECK (customer_type IN ('customer','contractor')),
  company TEXT,
  gstin VARCHAR(20)
);

CREATE TABLE otp_codes (
  id VARCHAR(64) PRIMARY KEY,
  phone VARCHAR(20) NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_otp_phone ON otp_codes(phone);

CREATE TABLE revoked_tokens (
  id VARCHAR(64) PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_revoked_tokens_exp ON revoked_tokens(expires_at);

-- ---------- Catalogue ----------
CREATE TABLE units (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  label TEXT NOT NULL,
  short_label VARCHAR(32) NOT NULL DEFAULT '',
  step NUMERIC(12,3) NOT NULL DEFAULT 1 CHECK (step > 0)
);

CREATE TABLE categories (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(160) NOT NULL,
  name TEXT NOT NULL,
  parent_id VARCHAR(64) REFERENCES categories(id) ON DELETE RESTRICT,
  image TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  nav_group TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX idx_categories_parent ON categories(parent_id);
CREATE UNIQUE INDEX uq_categories_slug ON categories(COALESCE(parent_id, ''), slug);

CREATE TABLE brands (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL UNIQUE,
  tier VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (tier IN ('value','standard','premium'))
);

CREATE TABLE products (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(200) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  brand_id VARCHAR(64) NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
  category_id VARCHAR(64) NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  subcategory_id VARCHAR(64) REFERENCES categories(id) ON DELETE SET NULL,
  grade TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  certifications JSONB NOT NULL DEFAULT '[]',
  unit_id VARCHAR(64) NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  weight_kg NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (weight_kg >= 0),
  volume_m3 NUMERIC(12,5) NOT NULL DEFAULT 0 CHECK (volume_m3 >= 0),
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18 CHECK (gst_rate >= 0 AND gst_rate <= 100),
  rating NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (rating >= 0 AND rating <= 5),
  review_count INT NOT NULL DEFAULT 0,
  tag TEXT,
  trending BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  keywords JSONB NOT NULL DEFAULT '[]',
  material_key VARCHAR(64)
);
CREATE INDEX idx_products_brand ON products(brand_id);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_subcategory ON products(subcategory_id);
CREATE INDEX idx_products_unit ON products(unit_id);
CREATE INDEX idx_products_material ON products(material_key);
CREATE INDEX idx_products_active ON products(active, trending);

CREATE TABLE product_specifications (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  spec_key TEXT NOT NULL,
  spec_value TEXT NOT NULL,
  position INT NOT NULL DEFAULT 0,
  UNIQUE (product_id, spec_key)
);

CREATE TABLE product_images (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  position INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_product_images_product ON product_images(product_id, position);

-- supplier_prices is the "offer" exposed by the API; stock lives in inventory.
CREATE TABLE supplier_prices (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  supplier_id VARCHAR(64) NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  price NUMERIC(14,2) NOT NULL CHECK (price > 0),
  min_order_qty NUMERIC(14,3) NOT NULL DEFAULT 1 CHECK (min_order_qty > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (product_id, supplier_id)
);
CREATE INDEX idx_supplier_prices_supplier ON supplier_prices(supplier_id);
CREATE INDEX idx_supplier_prices_price ON supplier_prices(price);

CREATE TABLE inventory (
  id VARCHAR(64) PRIMARY KEY,
  offer_id VARCHAR(64) NOT NULL UNIQUE REFERENCES supplier_prices(id) ON DELETE CASCADE,
  stock NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock_threshold NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0)
);

CREATE TABLE bulk_price_tiers (
  id VARCHAR(64) PRIMARY KEY,
  offer_id VARCHAR(64) NOT NULL REFERENCES supplier_prices(id) ON DELETE CASCADE,
  min_qty NUMERIC(14,3) NOT NULL CHECK (min_qty > 0),
  price NUMERIC(14,2) NOT NULL CHECK (price > 0),
  UNIQUE (offer_id, min_qty)
);

-- ---------- Customer data ----------
CREATE TABLE addresses (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  line1 TEXT NOT NULL,
  location_id VARCHAR(64) NOT NULL REFERENCES locations(id),
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'Tamil Nadu',
  pincode VARCHAR(10) NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_addresses_user ON addresses(user_id);
CREATE INDEX idx_addresses_location ON addresses(location_id);

CREATE TABLE coupons (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  type VARCHAR(16) NOT NULL CHECK (type IN ('percent','flat')),
  value NUMERIC(14,2) NOT NULL CHECK (value > 0),
  min_order NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  max_discount NUMERIC(14,2) CHECK (max_discount >= 0),
  expires_at VARCHAR(40) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_limit INT NOT NULL DEFAULT 0 CHECK (usage_limit >= 0),
  used INT NOT NULL DEFAULT 0 CHECK (used >= 0),
  supplier_id VARCHAR(64) REFERENCES suppliers(id) ON DELETE CASCADE,
  CHECK (type <> 'percent' OR value <= 100)
);
CREATE INDEX idx_coupons_supplier ON coupons(supplier_id);

CREATE TABLE carts (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  coupon_code VARCHAR(40)
);
CREATE TABLE cart_items (
  id VARCHAR(64) PRIMARY KEY,
  cart_id VARCHAR(64) NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  offer_id VARCHAR(64) NOT NULL REFERENCES supplier_prices(id) ON DELETE CASCADE,
  qty NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  saved BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (cart_id, offer_id)
);
CREATE INDEX idx_cart_items_offer ON cart_items(offer_id);

CREATE TABLE wishlists (
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX idx_wishlists_product ON wishlists(product_id);

-- ---------- Orders & payments ----------
CREATE TABLE payments (
  id VARCHAR(64) PRIMARY KEY,
  checkout_id VARCHAR(64) NOT NULL UNIQUE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id),
  method VARCHAR(16) NOT NULL CHECK (method IN ('upi','card','netbanking','cod')),
  gateway VARCHAR(16) NOT NULL CHECK (gateway IN ('demo','razorpay','cod')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  reference TEXT NOT NULL DEFAULT '',
  gateway_payment_id TEXT,
  status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','partially_refunded','refunded','void')),
  reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  demo BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_payments_user ON payments(user_id);
CREATE INDEX idx_payments_reference ON payments(reference);
CREATE INDEX idx_payments_status ON payments(status);

CREATE TABLE orders (
  id VARCHAR(64) PRIMARY KEY,
  number VARCHAR(32) NOT NULL UNIQUE,
  checkout_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id),
  customer_name TEXT NOT NULL,
  supplier_id VARCHAR(64) NOT NULL REFERENCES suppliers(id),
  subtotal NUMERIC(14,2) NOT NULL,
  discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  delivery_charge NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL,
  commission_rate NUMERIC(6,2) NOT NULL DEFAULT 0,
  commission NUMERIC(14,2) NOT NULL DEFAULT 0,
  coupon_code VARCHAR(40),
  status VARCHAR(24) NOT NULL DEFAULT 'placed' CHECK (status IN ('placed','accepted','packed','dispatched','delivered','rejected','cancelled','return_requested','returned')),
  address JSONB NOT NULL,
  delivery_speed VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (delivery_speed IN ('standard','express')),
  scheduled_date VARCHAR(40) NOT NULL DEFAULT '',
  payment_id VARCHAR(64) NOT NULL REFERENCES payments(id),
  request_type VARCHAR(16) CHECK (request_type IN ('cancel','return')),
  request_reason TEXT,
  request_status VARCHAR(16) CHECK (request_status IN ('open','approved','declined')),
  request_at TIMESTAMPTZ
);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_supplier ON orders(supplier_id, status);
CREATE INDEX idx_orders_checkout ON orders(checkout_id);
CREATE INDEX idx_orders_payment ON orders(payment_id);
CREATE INDEX idx_orders_status ON orders(status);

CREATE TABLE order_items (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  offer_id VARCHAR(64) REFERENCES supplier_prices(id) ON DELETE SET NULL,
  product_id VARCHAR(64) REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  qty NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  unit_price NUMERIC(14,2) NOT NULL,
  gst_rate NUMERIC(5,2) NOT NULL,
  total NUMERIC(14,2) NOT NULL,
  position INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_offer ON order_items(offer_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);

CREATE TABLE order_status_events (
  id VARCHAR(64) PRIMARY KEY,
  seq BIGSERIAL NOT NULL,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status VARCHAR(40) NOT NULL,
  note TEXT
);
CREATE INDEX idx_order_events_order ON order_status_events(order_id, seq);

CREATE TABLE refunds (
  id VARCHAR(64) PRIMARY KEY,
  payment_id VARCHAR(64) NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  order_id VARCHAR(64) NOT NULL UNIQUE REFERENCES orders(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  status VARCHAR(16) NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','processing','completed')),
  gateway_refund_id TEXT
);
CREATE INDEX idx_refunds_payment ON refunds(payment_id);
CREATE INDEX idx_refunds_gateway ON refunds(gateway_refund_id);

CREATE TABLE payouts (
  id VARCHAR(64) PRIMARY KEY,
  supplier_id VARCHAR(64) NOT NULL REFERENCES suppliers(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','settled'))
);
CREATE INDEX idx_payouts_supplier ON payouts(supplier_id);

CREATE TABLE deliveries (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  supplier_id VARCHAR(64) NOT NULL REFERENCES suppliers(id),
  vehicle_type VARCHAR(16) NOT NULL CHECK (vehicle_type IN ('Tata Ace','Mini truck','LCV','Lorry','Taurus')),
  vehicle_number VARCHAR(32) NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  driver_phone VARCHAR(20) NOT NULL DEFAULT '',
  scheduled_date VARCHAR(40) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','assigned','in_transit','delivered','failed','cancelled')),
  proof_received_by TEXT,
  proof_note TEXT,
  proof_photo TEXT,
  proof_at TIMESTAMPTZ
);
CREATE INDEX idx_deliveries_supplier ON deliveries(supplier_id, status);
CREATE INDEX idx_deliveries_status ON deliveries(status);

-- ---------- Quotations ----------
CREATE TABLE quotations (
  id VARCHAR(64) PRIMARY KEY,
  number VARCHAR(32) NOT NULL UNIQUE,
  user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  location_id VARCHAR(64) NOT NULL REFERENCES locations(id),
  notes TEXT NOT NULL DEFAULT '',
  required_by VARCHAR(40) NOT NULL DEFAULT '',
  supplier_ids JSONB NOT NULL DEFAULT '[]',
  accepted_supplier_id VARCHAR(64) REFERENCES suppliers(id) ON DELETE SET NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open','quoted','accepted','closed'))
);
CREATE INDEX idx_quotations_user ON quotations(user_id);
CREATE INDEX idx_quotations_location ON quotations(location_id);
CREATE INDEX idx_quotations_suppliers ON quotations USING GIN (supplier_ids);
CREATE INDEX idx_quotations_status ON quotations(status);

CREATE TABLE quotation_items (
  id VARCHAR(64) PRIMARY KEY,
  quotation_id VARCHAR(64) NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  product_id VARCHAR(64) REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  qty NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  unit TEXT NOT NULL DEFAULT '',
  position INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_quotation_items_q ON quotation_items(quotation_id);
CREATE INDEX idx_quotation_items_p ON quotation_items(product_id);

CREATE TABLE quotation_responses (
  id VARCHAR(64) PRIMARY KEY,
  quotation_id VARCHAR(64) NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  supplier_id VARCHAR(64) NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  valid_until VARCHAR(40) NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (quotation_id, supplier_id)
);
CREATE INDEX idx_quotation_responses_s ON quotation_responses(supplier_id);

-- ---------- Engagement ----------
CREATE TABLE reviews (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL DEFAULT '',
  UNIQUE (product_id, user_id)
);
CREATE INDEX idx_reviews_user ON reviews(user_id);

CREATE TABLE projects (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT '',
  area_sqft NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (area_sqft >= 0),
  location_id VARCHAR(64) NOT NULL REFERENCES locations(id),
  budget VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (budget IN ('value','standard','premium'))
);
CREATE INDEX idx_projects_user ON projects(user_id);
CREATE INDEX idx_projects_location ON projects(location_id);

CREATE TABLE project_materials (
  id VARCHAR(64) NOT NULL,
  project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  qty NUMERIC(14,3) NOT NULL CHECK (qty >= 0),
  unit TEXT NOT NULL DEFAULT '',
  offer_id VARCHAR(64) REFERENCES supplier_prices(id) ON DELETE SET NULL,
  purchased BOOLEAN NOT NULL DEFAULT FALSE,
  basis VARCHAR(16) NOT NULL DEFAULT 'estimate' CHECK (basis IN ('estimate','verified')),
  position INT NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, id)
);
CREATE INDEX idx_project_materials_offer ON project_materials(offer_id);

CREATE TABLE ai_conversations (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
  messages JSONB NOT NULL DEFAULT '[]',
  state JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_ai_conversations_user ON ai_conversations(user_id);

CREATE TABLE support_tickets (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  order_id VARCHAR(64) REFERENCES orders(id) ON DELETE SET NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  priority VARCHAR(16) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high'))
);
CREATE INDEX idx_tickets_user ON support_tickets(user_id);
CREATE INDEX idx_tickets_order ON support_tickets(order_id);
CREATE INDEX idx_tickets_status ON support_tickets(status);

CREATE TABLE ticket_messages (
  id VARCHAR(64) PRIMARY KEY,
  seq BIGSERIAL NOT NULL,
  ticket_id VARCHAR(64) NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender VARCHAR(16) NOT NULL CHECK (sender IN ('customer','staff')),
  text TEXT NOT NULL
);
CREATE INDEX idx_ticket_messages_t ON ticket_messages(ticket_id, seq);

CREATE TABLE audit_log (
  id VARCHAR(64) PRIMARY KEY,
  actor_id VARCHAR(64),
  actor_role VARCHAR(32),
  action VARCHAR(64) NOT NULL,
  entity VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64),
  details JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX idx_audit_actor ON audit_log(actor_id);

-- ---------- Audit columns on every table ----------
CREATE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'flyway_schema_history' LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), ADD COLUMN created_by VARCHAR(64), ADD COLUMN updated_by VARCHAR(64)', t);
    EXECUTE format('CREATE TRIGGER trg_%s_touch BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t, t);
  END LOOP;
END $$;

CREATE INDEX idx_orders_created ON orders(created_at DESC);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX idx_otp_created ON otp_codes(phone, created_at DESC);

-- ---------- Reference data required in every environment ----------
INSERT INTO roles(id, description) VALUES
  ('customer','Retail buyer'), ('contractor','Trade buyer'), ('supplier','Marketplace seller'),
  ('admin','Full administrator'), ('ops','Operations staff'), ('support','Customer support staff');

INSERT INTO permissions(id) SELECT unnest(ARRAY['customers','suppliers','verification','catalogue','inventory','orders','payments','coupons','commissions','deliveries','analytics','support','quotations','team','users:read','orders:read']);
INSERT INTO role_permissions(role_id, permission_id) SELECT 'admin', id FROM permissions;
INSERT INTO role_permissions(role_id, permission_id) SELECT 'ops', unnest(ARRAY['catalogue','inventory','orders','deliveries','quotations','analytics','orders:read']);
INSERT INTO role_permissions(role_id, permission_id) SELECT 'support', unnest(ARRAY['support','users:read','orders:read']);

INSERT INTO locations(id, name, city, pincode, distance_km) VALUES
  ('coimbatore','Coimbatore (city)','Coimbatore','641001',8),
  ('gandhipuram','Gandhipuram','Coimbatore','641012',6),
  ('rs-puram','R.S. Puram','Coimbatore','641002',7),
  ('peelamedu','Peelamedu','Coimbatore','641004',10),
  ('ganapathy','Ganapathy','Coimbatore','641006',9),
  ('singanallur','Singanallur','Coimbatore','641005',12),
  ('saravanampatti','Saravanampatti','Coimbatore','641035',14),
  ('vadavalli','Vadavalli','Coimbatore','641041',13),
  ('sulur','Sulur','Coimbatore','641402',22),
  ('tiruppur','Tiruppur','Tiruppur','641601',55),
  ('erode','Erode','Erode','638001',100),
  ('salem','Salem','Salem','636001',165),
  ('chennai','Chennai','Chennai','600001',500);

INSERT INTO units(id, code, label, short_label, step) VALUES
  ('bag','bag','Bag','bag',1), ('kg','kg','Kilogram','kg',10), ('tonne','tonne','Tonne','tonne',1),
  ('piece','piece','Piece','pc',1), ('cft','cft','Cubic feet','cu.ft',10), ('cum','cum','Cubic metre','cu.m',1),
  ('sqft','sqft','Square feet','sq.ft',10), ('bundle','bundle','Bundle','bundle',1), ('box','box','Box','box',1),
  ('litre','litre','Litre','litre',1), ('coil','coil','Coil','coil',1), ('bucket','bucket','Bucket','bucket',1);
-- ISO-8601 UTC timestamp with millisecond precision, matching JavaScript Date.toISOString().
CREATE FUNCTION iso(ts TIMESTAMPTZ) RETURNS TEXT LANGUAGE sql IMMUTABLE AS
$$ SELECT to_char(ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;