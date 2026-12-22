import { z } from "zod";
import { PURPOSES } from "@/lib/db/types";

export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of digits) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Bitte Uhrzeit wie 08:30 eingeben.");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte ein Datum eingeben.");

export const addressSchema = z.object({
  label: z.string().optional(),
  street: z.string().trim().min(1, "Bitte Straße und Hausnummer eingeben."),
  postcode: z.string().regex(/^\d{5}$/, "Die Postleitzahl hat 5 Ziffern."),
  city: z.string().trim().min(1, "Bitte Ort eingeben."),
  lat: z.number().optional(),
  lon: z.number().optional(),
});

export const ibanSchema = z
  .string()
  .refine(isValidIban, "Diese IBAN scheint nicht zu stimmen. Bitte prüfen.");

export const bicSchema = z
  .string()
  .trim()
  .refine((v) => v.length === 8 || v.length === 11, "Die BIC hat 8 oder 11 Zeichen.");

export const purposeSchema = z.enum(PURPOSES);

const cost = z
  .number()
  .min(0.01, "Betrag zwischen 0,01 und 999,99 €.")
  .max(999.99, "Betrag zwischen 0,01 und 999,99 €.");

export const MIN_DATE = "2022-01-01";

export const visitSchema = z
  .object({
    date: date.refine((d) => d >= MIN_DATE, "Das Datum darf nicht vor dem 01.01.2022 liegen."),
    endDate: date.optional(),
    purpose: purposeSchema,
    startTime: time,
    endTime: time,
    vehicle: z.enum(["car", "two-wheeler"]),
    distanceKm: z
      .number()
      .int("Bitte ganze Kilometer eingeben.")
      .min(1, "Kilometer zwischen 1 und 2000.")
      .max(2000, "Kilometer zwischen 1 und 2000."),
    passengers: z.number().int().min(0, "0 bis 10 Personen.").max(10, "0 bis 10 Personen."),
    passengerKm: z.number().int().min(1).max(2000).optional(),
    publicTransportCost: cost.optional(),
    otherCost: cost.optional(),
  })
  .refine((v) => !v.endDate || v.endDate > v.date, {
    message: "Das Enddatum muss nach dem Beginn-Datum liegen.",
    path: ["endDate"],
  })
  .refine((v) => !!v.endDate || v.endTime > v.startTime, {
    message: "Das Ende muss nach dem Beginn liegen.",
    path: ["endTime"],
  })
  .refine((v) => v.passengers === 0 || v.passengerKm !== undefined, {
    message: "Bitte die Mitfahr-Kilometer angeben.",
    path: ["passengerKm"],
  });

export const personalSchema = z.object({
  fullName: z.string().trim().min(1, "Bitte Namen eingeben."),
  homeAddress: addressSchema,
  stillTeachingAtSchool: z.boolean(),
});

export const bankSchema = z.object({
  bankName: z.string().trim().min(1, "Bitte Bank eingeben."),
  iban: ibanSchema,
  bic: bicSchema,
  accountKnown: z.boolean(),
});

export function isBankComplete(p: { bankName: string; iban: string; bic: string }): boolean {
  return bankSchema.pick({ bankName: true, iban: true, bic: true }).safeParse(p).success;
}

export const cycleSchema = z
  .object({
    name: z.string().trim().min(1, "Bitte einen Namen eingeben."),
    startDate: date,
    endDate: date,
    visitsPerStudent: z.number({ message: "Bitte eine Zahl eingeben." }).int("Bitte eine ganze Zahl eingeben.").min(1, "Mindestens 1.").max(50, "Höchstens 50.").optional(),
  })
  .refine((v) => v.endDate > v.startDate, {
    message: "Das Ende muss nach dem Beginn liegen.",
    path: ["endDate"],
  });
