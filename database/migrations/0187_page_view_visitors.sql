CREATE TABLE IF NOT EXISTS page_view_visitors (
  day date NOT NULL,
  visitor_hash text NOT NULL,
  ip_hash text,
  PRIMARY KEY (day, visitor_hash)
);
