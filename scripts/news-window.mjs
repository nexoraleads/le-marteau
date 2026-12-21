const twoDays = 48 * 60 * 60 * 1000;

export function filterNewsWindow(xml, now = Date.now()) {
  let count = 0;
  // Entries come from our sitemap generator, which writes one escaped XML record per line.
  return xml.replace(/^  <url>.*?<news:publication_date>([^<]+)<\/news:publication_date>.*?<\/url>\n/gm, (entry, date) => {
    // For a date-only byline, use the start of that day in Kinshasa as the conservative cutoff.
    const timestamp = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00+01:00` : date);
    return timestamp <= now && timestamp >= now - twoDays && count++ < 1000 ? entry : '';
  });
}
