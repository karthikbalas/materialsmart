-- Find Professionals: contractors, verified projects, customer reviews and enquiries.
-- Ratings and verified-project counts are derived from these tables and are deliberately not stored.
CREATE SEQUENCE contractor_enquiry_number_seq START 3001;

-- Cities open for service areas, projects and enquiries. Keep in step with CITIES in shared/professionals/index.ts.
CREATE TABLE professional_cities (
  id VARCHAR(80) PRIMARY KEY,
  state VARCHAR(80) NOT NULL
);

CREATE TABLE contractors (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  slug VARCHAR(160) NOT NULL UNIQUE CHECK (slug NOT IN ('projects','compare','request','review')),
  business_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',
  business_type VARCHAR(20) NOT NULL CHECK (business_type IN ('individual','proprietorship','partnership','llp','private_limited')),
  established_year INT NOT NULL CHECK (established_year >= 1950),
  team_size INT NOT NULL CHECK (team_size > 0),
  city VARCHAR(80) NOT NULL REFERENCES professional_cities(id),
  state VARCHAR(80) NOT NULL,
  pincode VARCHAR(6) NOT NULL,
  budget_min NUMERIC(14,2) NOT NULL CHECK (budget_min >= 0),
  budget_max NUMERIC(14,2) NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  gstin VARCHAR(20) NOT NULL DEFAULT '',
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  show_phone BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','verified','rejected','suspended')),
  verification_note TEXT NOT NULL DEFAULT '',
  verified_at TIMESTAMPTZ,
  sponsored_until DATE,
  sponsor_reference TEXT NOT NULL DEFAULT '',
  demo BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (budget_max > budget_min),
  CHECK (sponsored_until IS NULL OR status = 'verified')
);
CREATE UNIQUE INDEX uq_contractors_gstin ON contractors(gstin) WHERE gstin <> '';
CREATE INDEX idx_contractors_status ON contractors(status);
CREATE INDEX idx_contractors_city ON contractors(city);

CREATE TABLE contractor_documents (
  id VARCHAR(64) PRIMARY KEY,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('gst','pan','udyam','licence','insurance','other')),
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','rejected')),
  note TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX idx_contractor_documents_c ON contractor_documents(contractor_id);

CREATE TABLE contractor_specialisations (
  id VARCHAR(64) PRIMARY KEY,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  category VARCHAR(16) NOT NULL CHECK (category IN ('residential','commercial','renovation','interior')),
  services JSONB NOT NULL DEFAULT '[]',
  UNIQUE (contractor_id, category)
);
CREATE INDEX idx_contractor_specialisations_cat ON contractor_specialisations(category);

CREATE TABLE service_areas (
  id VARCHAR(64) PRIMARY KEY,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  state VARCHAR(80) NOT NULL,
  city VARCHAR(80) NOT NULL REFERENCES professional_cities(id),
  locality VARCHAR(80) NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX uq_service_areas ON service_areas(contractor_id, city, lower(locality));
CREATE INDEX idx_service_areas_city ON service_areas(city);

CREATE TABLE construction_projects (
  id VARCHAR(64) PRIMARY KEY,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(16) NOT NULL CHECK (category IN ('residential','commercial','renovation','interior')),
  project_type VARCHAR(60) NOT NULL,
  city VARCHAR(80) NOT NULL REFERENCES professional_cities(id),
  state VARCHAR(80) NOT NULL,
  locality VARCHAR(80) NOT NULL,
  built_up_sqft INT NOT NULL CHECK (built_up_sqft > 0),
  floors INT NOT NULL CHECK (floors > 0),
  approx_cost NUMERIC(14,2) NOT NULL CHECK (approx_cost > 0),
  duration_months INT NOT NULL CHECK (duration_months > 0),
  completed_on DATE NOT NULL,
  materials JSONB NOT NULL DEFAULT '[]',
  stage VARCHAR(32) NOT NULL DEFAULT 'submitted' CHECK (stage IN ('submitted','documentation_review','customer_contact_pending','site_verification_pending','verified','rejected')),
  verified_at TIMESTAMPTZ,
  site_address TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  customer_email VARCHAR(254) NOT NULL DEFAULT '',
  customer_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
  invite_code VARCHAR(16) NOT NULL DEFAULT '',
  consent_publish BOOLEAN NOT NULL DEFAULT FALSE,
  consent_locality BOOLEAN NOT NULL DEFAULT FALSE,
  -- A project can never be published without the customer's recorded consent.
  CHECK (stage <> 'verified' OR (consent_publish AND verified_at IS NOT NULL))
);
CREATE INDEX idx_construction_projects_c ON construction_projects(contractor_id);
CREATE INDEX idx_construction_projects_stage ON construction_projects(stage);
CREATE INDEX idx_construction_projects_city ON construction_projects(city);
CREATE INDEX idx_construction_projects_cust ON construction_projects(customer_user_id);
CREATE UNIQUE INDEX uq_construction_projects_code ON construction_projects(invite_code) WHERE invite_code <> '';

CREATE TABLE project_media (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES construction_projects(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption VARCHAR(120) NOT NULL DEFAULT '',
  position INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_project_media_p ON project_media(project_id, position);

CREATE TABLE project_verifications (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES construction_projects(id) ON DELETE CASCADE,
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('stage','note','call','site_visit')),
  from_stage VARCHAR(32),
  stage VARCHAR(32) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  contractor_note TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '[]',
  call JSONB,
  actor_id VARCHAR(64),
  actor_name TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_project_verifications_p ON project_verifications(project_id);

CREATE TABLE customer_reviews (
  id VARCHAR(64) PRIMARY KEY,
  -- One review per verified project.
  project_id VARCHAR(64) NOT NULL UNIQUE REFERENCES construction_projects(id) ON DELETE CASCADE,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  quality INT NOT NULL CHECK (quality BETWEEN 1 AND 5),
  timeline INT NOT NULL CHECK (timeline BETWEEN 1 AND 5),
  budget INT NOT NULL CHECK (budget BETWEEN 1 AND 5),
  communication INT NOT NULL CHECK (communication BETWEEN 1 AND 5),
  after_service INT NOT NULL CHECK (after_service BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  consent_publish BOOLEAN NOT NULL,
  consent_name BOOLEAN NOT NULL DEFAULT FALSE,
  consent_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected','removed','withdrawn')),
  published_at TIMESTAMPTZ,
  reply_text TEXT,
  reply_at TIMESTAMPTZ,
  CHECK (status <> 'published' OR consent_publish)
);
CREATE INDEX idx_customer_reviews_c ON customer_reviews(contractor_id, status);
CREATE INDEX idx_customer_reviews_u ON customer_reviews(user_id);

CREATE TABLE review_verifications (
  id VARCHAR(64) PRIMARY KEY,
  review_id VARCHAR(64) NOT NULL UNIQUE REFERENCES customer_reviews(id) ON DELETE CASCADE,
  project_id VARCHAR(64) NOT NULL REFERENCES construction_projects(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method VARCHAR(16) NOT NULL DEFAULT 'invite_code' CHECK (method = 'invite_code'),
  checks JSONB NOT NULL,
  flags JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE review_moderations (
  id VARCHAR(64) PRIMARY KEY,
  review_id VARCHAR(64) NOT NULL REFERENCES customer_reviews(id) ON DELETE CASCADE,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('decision','dispute')),
  action VARCHAR(16) NOT NULL CHECK (action IN ('publish','reject','remove','remove_reply','dispute')),
  reason VARCHAR(32) NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '[]',
  status VARCHAR(16) NOT NULL DEFAULT 'closed' CHECK (status IN ('closed','open','upheld','dismissed')),
  resolution TEXT NOT NULL DEFAULT '',
  actor_id VARCHAR(64),
  actor_name TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_review_moderations_r ON review_moderations(review_id);
CREATE UNIQUE INDEX uq_review_moderations_dispute ON review_moderations(review_id) WHERE kind = 'dispute';

CREATE TABLE contractor_enquiries (
  id VARCHAR(64) PRIMARY KEY,
  number VARCHAR(32) NOT NULL UNIQUE,
  contractor_id VARCHAR(64) NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(254) NOT NULL,
  category VARCHAR(16) NOT NULL CHECK (category IN ('residential','commercial','renovation','interior')),
  city VARCHAR(80) NOT NULL REFERENCES professional_cities(id),
  state VARCHAR(80) NOT NULL,
  locality VARCHAR(80) NOT NULL DEFAULT '',
  area_sqft INT NOT NULL DEFAULT 0 CHECK (area_sqft >= 0),
  budget NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  start_by DATE NOT NULL,
  message TEXT NOT NULL,
  consent_share BOOLEAN NOT NULL CHECK (consent_share),
  status VARCHAR(16) NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','quoted','accepted','declined','closed')),
  quote JSONB,
  contractor_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_contractor_enquiries_c ON contractor_enquiries(contractor_id, status);
CREATE INDEX idx_contractor_enquiries_u ON contractor_enquiries(user_id);

-- Files that only their uploader and authorised staff may open. The id is the stored file name.
CREATE TABLE private_files (
  id VARCHAR(64) PRIMARY KEY,
  owner_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_private_files_owner ON private_files(owner_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['professional_cities','contractors','contractor_documents','contractor_specialisations','service_areas','construction_projects','project_media',
      'project_verifications','customer_reviews','review_verifications','review_moderations','contractor_enquiries','private_files'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), ADD COLUMN created_by VARCHAR(64), ADD COLUMN updated_by VARCHAR(64)', t);
    EXECUTE format('CREATE TRIGGER trg_%s_touch BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t, t);
  END LOOP;
END $$;

-- The verification record is append-only.
CREATE FUNCTION forbid_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_project_verifications_locked BEFORE UPDATE ON project_verifications FOR EACH ROW EXECUTE FUNCTION forbid_update();

INSERT INTO permissions(id) VALUES ('professionals'), ('project_verification'), ('review_moderation'), ('sponsorship');
INSERT INTO role_permissions(role_id, permission_id) VALUES
  ('admin','professionals'), ('admin','project_verification'), ('admin','review_moderation'), ('admin','sponsorship'),
  ('ops','professionals'), ('ops','project_verification'), ('ops','review_moderation');

INSERT INTO professional_cities(state, id) VALUES
  ('Andhra Pradesh','Vijayawada'), ('Andhra Pradesh','Visakhapatnam'), ('Assam','Guwahati'), ('Bihar','Patna'), ('Chandigarh','Chandigarh'), ('Chhattisgarh','Raipur'), ('Delhi','New Delhi'), ('Goa','Panaji'),
  ('Gujarat','Ahmedabad'), ('Gujarat','Surat'), ('Gujarat','Vadodara'), ('Haryana','Gurugram'), ('Haryana','Faridabad'), ('Jharkhand','Ranchi'), ('Karnataka','Bengaluru'), ('Karnataka','Mangaluru'), ('Karnataka','Mysuru'),
  ('Kerala','Kochi'), ('Kerala','Kozhikode'), ('Kerala','Thiruvananthapuram'), ('Madhya Pradesh','Bhopal'), ('Madhya Pradesh','Indore'), ('Maharashtra','Mumbai'), ('Maharashtra','Nagpur'), ('Maharashtra','Pune'),
  ('Odisha','Bhubaneswar'), ('Puducherry','Puducherry'), ('Punjab','Ludhiana'), ('Rajasthan','Jaipur'), ('Tamil Nadu','Chennai'), ('Tamil Nadu','Coimbatore'), ('Tamil Nadu','Erode'), ('Tamil Nadu','Madurai'), ('Tamil Nadu','Salem'),
  ('Tamil Nadu','Tiruchirappalli'), ('Tamil Nadu','Tiruppur'), ('Telangana','Hyderabad'), ('Uttar Pradesh','Lucknow'), ('Uttar Pradesh','Noida'), ('Uttarakhand','Dehradun'), ('West Bengal','Kolkata');
