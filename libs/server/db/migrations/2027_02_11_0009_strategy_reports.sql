-- A database belongs to one product. Never store raw events or operator prose.
CREATE TABLE strategy_reports (
    cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly')),
    first_day DATE NOT NULL,
    sign_ups INTEGER NOT NULL CHECK (sign_ups >= 0),
    started INTEGER CHECK (started >= 0),
    ended INTEGER CHECK (ended >= 0),
    CHECK ((started IS NULL) = (ended IS NULL)),
    action TEXT NOT NULL CHECK (action IN ('lost', 'drop', 'stalled', 'none')),
    issues INTEGER[] NOT NULL DEFAULT '{}' CHECK (cardinality(issues) <= 3 AND 0 < ALL(issues)),
    PRIMARY KEY (cadence, first_day),
    CHECK (cadence = 'daily' OR extract(isodow FROM first_day) = 1)
);
