import DOMPurify from "dompurify";

// Same allow-list the API enforces when CMS content is saved
// (myyajmaan-api/routers/cms.py). Sanitizing again here, right before the
// HTML is put into the page, means that a bad row in the database (or a
// future server bug) still can't run script in a visitor's browser.
const RICH_TEXT_SANITIZE_OPTIONS = {
  ALLOWED_TAGS: ["p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "h2", "h3", "blockquote", "a"],
  ALLOWED_ATTR: ["href", "target", "rel"],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
};

export function sanitizeRichText(html) {
  return DOMPurify.sanitize(String(html || ""), RICH_TEXT_SANITIZE_OPTIONS);
}
