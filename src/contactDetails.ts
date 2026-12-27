import { t } from "./language";
import { supabase } from "./supabaseClient";

/** What people choose to show about themselves. Mirrors supabase/contact-details.sql. */
export type ContactDetails = { about: string; phone: string; email: string };

export const NO_DETAILS: ContactDetails = { about: "", phone: "", email: "" };

/** Null when they cannot be loaded, as before contact-details.sql has been run. */
export async function loadContactDetails(userId: string): Promise<ContactDetails | null> {
  const { data, error } = await supabase.from("contact_details").select("about, phone, email").eq("user_id", userId).maybeSingle();
  if (error) {
    console.warn("Contact info could not be loaded", error);
    return null;
  }
  return { ...NO_DETAILS, ...(data as ContactDetails | null) };
}

/** Returns what went wrong, or "". */
export async function saveContactDetails(userId: string, details: ContactDetails): Promise<string> {
  const { error } = await supabase.from("contact_details").upsert({
    user_id: userId,
    about: details.about.trim(),
    phone: details.phone.trim(),
    email: details.email.trim(),
    updated_at: new Date().toISOString(),
  });
  if (error) console.error("Contact info could not be saved", error);
  return error ? error.message || t("Your contact info could not be saved.") : "";
}
