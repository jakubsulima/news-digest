import "server-only";
import { cache } from "react";
import { getCurrentReader } from "./auth";
import { getReaderDigestSettings } from "./digest-settings";

import { cookies } from "next/headers";

import {
  normalizeReaderLocale,
  READER_LOCALE_COOKIE,
  type ReaderLocale,
} from "@/lib/reader-locale";

export const getReaderLocale = cache(async (): Promise<ReaderLocale> => {
  const user = await getCurrentReader();
  if (user) return normalizeReaderLocale((await getReaderDigestSettings(user.id)).locale);
  const cookieStore = await cookies();
  return normalizeReaderLocale(cookieStore.get(READER_LOCALE_COOKIE)?.value);
});

