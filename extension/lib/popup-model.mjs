export const EN_TEXTS = {
  ext_name: { message: "Open Map SEO" },
  ext_description: { message: "Shows your Open Map SEO account and reads the open profile identifier." },
  popup_account: { message: "Account" },
  popup_credits: { message: "Balance" },
  popup_store: { message: "Chrome Web Store" },
  popup_store_status: { message: "not yet" },
  popup_unpaired: { message: "Not paired" },
  popup_paired: { message: "Paired" },
  popup_sign_in: { message: "Sign in" },
  popup_sign_out: { message: "Sign out" },
  popup_code: { message: "Pairing code" },
  popup_origin: { message: "App address" },
  popup_recent: { message: "Recent profiles" },
  popup_report: { message: "Report a problem" },
  popup_empty: { message: "No recent profile" },
  popup_photos: { message: "Photo dates, experimental" },
  popup_origin_invalid: { message: "Check the app address and the pairing code." },
  popup_pair: { message: "Pair this browser" },
  popup_code_hint: { message: "From My account, then Extension" },
  popup_photos_hint: { message: "Reads when each photo went up" },
  popup_report_url: { message: "Page address" },
  popup_report_selector: { message: "Selector" },
  popup_optional: { message: "Optional" },
  popup_report_message: { message: "What went wrong" },
  popup_report_send: { message: "Send the report" },
  popup_footer: { message: "Read in this browser. Sent to Open Map SEO: identifiers, and lists you send to Leads" },
  panel_title: { message: "Open Map SEO" },
  panel_read: { message: "Read this profile, 0 credits" },
  panel_quick: { message: "Quick pre-analysis, 2 credits" },
  panel_full: { message: "Full pre-analysis, 5 credits" },
  panel_open: { message: "Open in Open Map SEO" },
  panel_copy_link: { message: "Copy review link" },
  panel_claimed: { message: "Claimed" },
  panel_unclaimed: { message: "Not claimed" },
  panel_claim_unknown: { message: "Claim status unknown" },
  panel_invite: { message: "This page shows a claim invite" },
  panel_cid: { message: "CID" },
  panel_place: { message: "Place ID" },
  panel_gps: { message: "Pin" },
  panel_questions: { message: "Question drafts" },
  panel_copy: { message: "Copy draft" },
  panel_no_questions: { message: "No questions on this screen" },
  panel_photos_off: { message: "Photo dates are off" },
  panel_photos_on: { message: "Read dates on this screen" },
  panel_photos_count: { message: "Photos in the last year" },
  panel_processed: { message: "Read in this browser" },
  panel_sent: { message: "Sent to Open Map SEO: identifiers, and a list only when you send it." },
  panel_number: { message: "Position" },
  panel_numbered: { message: "Results numbered on screen" },
  panel_waiting: { message: "Waiting for results to load" },
  panel_cat_word: { message: "Categories for this search" },
  panel_cat_profile: { message: "Categories vs. competitors" },
  panel_reviews_an: { message: "Review analysis, up to 1,000" },
  panel_posts_an: { message: "Posts analysis" },
  panel_card: { message: "Review card with QR" },
  panel_hotel: { message: "Hotel reviews" },
  panel_search_view: { message: "View in Search" },
  panel_feature: { message: "Feature ID" },
  panel_credits: { message: "credits" },
  panel_up_to: { message: "up to" },
  panel_pre_open: { message: "Pre-analysis in Open Map SEO" },
  panel_pre_title: { message: "Pre-analysis" },
  panel_pre_notice: { message: "Open the app to read this profile from Google. Nothing was charged yet." },
  panel_no_profile: { message: "Open a Maps or Search page" },
  panel_categories: { message: "Categories" },
  panel_draft_note: { message: "Edit the draft, then copy it. Nothing is posted to Google." },
  panel_unpaired: { message: "Pair this browser in the extension popup first" },
  panel_failed: { message: "Open Map SEO did not answer. Try again" },
  panel_export: { message: "Export list" },
  panel_export_cap: { message: "Results to load, up to 120" },
  panel_export_loading: { message: "Loading results" },
  panel_export_ready: { message: "Results ready to export" },
  panel_export_none: { message: "No results to export yet" },
  panel_export_stop: { message: "Stop loading" },
  panel_export_download: { message: "Download CSV" },
  panel_export_send: { message: "Send to Leads, free" },
  panel_export_sending: { message: "Sending to Leads" },
  panel_export_sent: { message: "Saved in Leads" },
  panel_export_open: { message: "Open the list in Leads" },
  panel_export_pair: { message: "Pair this browser in the popup to send the list to Leads" },
  csv_name: { message: "Name" },
  csv_rating: { message: "Rating" },
  csv_reviews: { message: "Reviews" },
  csv_category: { message: "Category" },
  csv_address: { message: "Address" },
  csv_phone: { message: "Phone" },
  csv_website: { message: "Website" },
  csv_maps: { message: "Google Maps link" },
  csv_cid: { message: "CID" },
  csv_place: { message: "Place ID" },
};

export function popupModel(session, catalogEntries = EN_TEXTS) {
  const msg = (key) => catalogEntries[key].message;
  const paired = session.state === "paired";
  const name = paired && typeof session.name === "string" && session.name.trim() && !session.name.includes("@") ? session.name.trim() : null;
  const balance = session.credits;
  const credits = paired && typeof balance === "number" && Number.isInteger(balance) && balance >= 0 ? String(balance) : null;
  const seenItems = Array.isArray(session.seen)
    ? session.seen
        .map((item) => item?.name)
        .filter((seenName) => typeof seenName === "string" && seenName.trim() && !seenName.includes("@"))
        .slice(0, 5)
    : [];
  return {
    account: name ?? "—",
    credits: credits ?? "—",
    store: msg("popup_store_status"),
    pairing: paired ? msg("popup_paired") : msg("popup_unpaired"),
    seen: seenItems,
    photosOn: session.photosOn === true,
    pairOpen: !paired || Boolean(session.notice),
  };
}

export function applyPopup(write, session, catalog = EN_TEXTS) {
  for (const key of Object.keys(catalog)) {
    if (key === "ext_name" || key === "ext_description") continue;
    write(key, catalog[key].message);
  }
  const model = popupModel(session, catalog);
  write("account", model.account);
  write("credits", model.credits);
  write("store", model.store);
  write("pairing", model.pairing);
  return model;
}
