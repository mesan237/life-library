ALTER TABLE "discoveries" ADD COLUMN "search_document" "tsvector";--> statement-breakpoint
CREATE INDEX "discoveries_search_document_index" ON "discoveries" USING gin ("search_document");--> statement-breakpoint
-- Hand-written: search configurations that remove accents before stemming (ADR 0003).
CREATE TEXT SEARCH CONFIGURATION life_en (COPY = english);--> statement-breakpoint
ALTER TEXT SEARCH CONFIGURATION life_en ALTER MAPPING FOR hword, hword_part, word WITH unaccent, english_stem;--> statement-breakpoint
CREATE TEXT SEARCH CONFIGURATION life_fr (COPY = french);--> statement-breakpoint
ALTER TEXT SEARCH CONFIGURATION life_fr ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem;--> statement-breakpoint
-- Rebuilds one Discovery's search document from everything it is found by: its text
-- (weight A), Claims and Summary (B), Notes, Tags and Source name (C). It uses the
-- Discovery's language, or the user's preferred language until one is detected.
CREATE FUNCTION refresh_search_document(target text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  config regconfig;
BEGIN
  SELECT CASE coalesce(d.language, u.preferred_language) WHEN 'fr' THEN 'life_fr'::regconfig ELSE 'life_en'::regconfig END
    INTO config
    FROM discoveries d JOIN users u ON u.id = d.user_id
    WHERE d.id = target;
  IF config IS NULL THEN
    RETURN; -- The Discovery is being deleted.
  END IF;
  UPDATE discoveries d SET search_document =
      setweight(to_tsvector(config, coalesce(c.text, '') || ' ' || coalesce(d.ai_text, '')), 'A')
      || setweight(to_tsvector(config,
           coalesce((SELECT string_agg(cl.text, ' ') FROM claims cl WHERE cl.discovery_id = d.id), '')
           || ' ' || coalesce(d.summary, '')), 'B')
      || setweight(to_tsvector(config,
           coalesce((SELECT string_agg(n.text, ' ') FROM notes n WHERE n.discovery_id = d.id), '')
           || ' ' || coalesce((SELECT string_agg(t.name, ' ') FROM discovery_tags dt JOIN tags t ON t.id = dt.tag_id WHERE dt.discovery_id = d.id), '')
           || ' ' || coalesce((SELECT s.name FROM sources s WHERE s.id = d.source_id), '')), 'C')
    FROM captures c
    WHERE d.id = target AND c.id = d.capture_id;
END;
$$;--> statement-breakpoint
CREATE FUNCTION search_document_from_discovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_search_document(NEW.id);
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- Only changes to what is searched trigger a rebuild; writing search_document itself does not.
CREATE TRIGGER discoveries_search_document AFTER INSERT OR UPDATE OF ai_text, summary, language, source_id
  ON discoveries FOR EACH ROW EXECUTE FUNCTION search_document_from_discovery();--> statement-breakpoint
CREATE FUNCTION search_document_from_child() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM refresh_search_document(NEW.discovery_id);
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM refresh_search_document(OLD.discovery_id);
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER claims_search_document AFTER INSERT OR UPDATE OR DELETE ON claims
  FOR EACH ROW EXECUTE FUNCTION search_document_from_child();--> statement-breakpoint
CREATE TRIGGER notes_search_document AFTER INSERT OR UPDATE OR DELETE ON notes
  FOR EACH ROW EXECUTE FUNCTION search_document_from_child();--> statement-breakpoint
CREATE TRIGGER discovery_tags_search_document AFTER INSERT OR UPDATE OR DELETE ON discovery_tags
  FOR EACH ROW EXECUTE FUNCTION search_document_from_child();--> statement-breakpoint
CREATE FUNCTION search_document_from_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item record;
BEGIN
  FOR item IN SELECT id FROM discoveries WHERE source_id = NEW.id LOOP
    PERFORM refresh_search_document(item.id);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER sources_search_document AFTER UPDATE OF name ON sources
  FOR EACH ROW EXECUTE FUNCTION search_document_from_source();--> statement-breakpoint
-- A user changing their preferred language changes the dictionary of Discoveries with no detected language.
CREATE FUNCTION search_document_from_user() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item record;
BEGIN
  FOR item IN SELECT id FROM discoveries WHERE user_id = NEW.id AND language IS NULL LOOP
    PERFORM refresh_search_document(item.id);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER users_search_document AFTER UPDATE OF preferred_language ON users
  FOR EACH ROW EXECUTE FUNCTION search_document_from_user();--> statement-breakpoint
-- Discoveries captured before this migration get their search document.
SELECT refresh_search_document(id) FROM discoveries;
