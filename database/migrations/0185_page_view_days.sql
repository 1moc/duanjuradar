CREATE TABLE IF NOT EXISTS page_view_days (
  day date NOT NULL,
  path text NOT NULL,
  views integer NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (day, path)
);
