import "./sheet.css";
import "./print.css";
import { RATES } from "@/lib/calc/rates";
import type { SheetPage } from "@/lib/calc/paginate";
import { addressLines, dateDE, duration, money } from "@/lib/format";
import type { Address, TeacherProfile } from "@/lib/db/types";

// column widths in mm (sum = 277, A4 landscape)
const COLS = [16, 22, 44, 44, 12, 12, 16, 14, 14, 13, 13, 13, 13, 16, 15];

const DECLARATION =
  "Ich versichere die Richtigkeit meiner Angaben. Die eingesetzten Auslagen sind mir wirklich entstanden.\nBei der Wahl des Beförderungsmittels habe ich gemäß § 2 Abs. 3 Satz 3 LRKG neben wirtschaftlichen Gesichtspunkten insbesondere Aspekte des Klimaschutzes berücksichtigt.";

const Mark = ({ on }: { on: boolean }) => <span className="sheet-mark">{on ? "x" : ""}</span>;
const cityLine = (a: Address) => `${a.postcode} ${a.city}`;
const euro = (n: number) => (n ? money(n) : "");

interface Props {
  profile: TeacherProfile;
  pages: SheetPage[];
  printDate: string; // ISO
  /** makes filled rows clickable on screen */
  onRowClick?: (visitId: string) => void;
}

export function Sheet({ profile, pages, printDate, onRowClick }: Props) {
  return (
    <div className="sheet-root">
      {pages.map((page, i) => {
        // every page states the period of its own visits (they are sorted by date)
        const dates = page.visits.map((v) => v.date).sort();
        const period = dates.length ? `${dateDE(dates[0])} – ${dateDE(dates[dates.length - 1])}` : "";
        return (
        <section className="sheet-page" key={i} aria-label={`Seite ${i + 1} von ${pages.length}`}>
          <div className="sheet-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/sheet/zfsl-logo.png" alt="ZfsL" />
            <div className="org">{"Zentrum für schulpraktische Lehrerausbildung\nDortmund"}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/sheet/nrw-logo.jpg" alt="Nordrhein-Westfalen" />
          </div>
          <div className="sheet-title">Reisekostenabrechnung{pages.length > 1 ? ` (Seite ${i + 1} von ${pages.length})` : ""}</div>

          <div className="sheet-top">
            <div>
              <div className="line">{profile.fullName}</div>
              <div className="line">{profile.homeAddress.street}</div>
              <div className="line">{cityLine(profile.homeAddress)}</div>
              <div className="line">
                <span className="lbl">Adresse d. Dienststelle</span>
              </div>
              <div className="line">
                {profile.dienststelleAddress && `${profile.dienststelleAddress.street}, ${cityLine(profile.dienststelleAddress)}`}
              </div>
              <div className="line">
                <span className="lbl">Wird noch Unterricht in der Schule erteilt?</span>
                <Mark on={profile.stillTeachingAtSchool} /> Ja <Mark on={!profile.stillTeachingAtSchool} /> Nein
              </div>
            </div>
            <div>
              <div className="line">
                <Mark on={profile.accountKnown} /> bekanntes Konto <Mark on={!profile.accountKnown} /> neues Konto
              </div>
              <div className="line"><span className="lbl">Abrechnungszeitraum: </span>{period}</div>
              <div className="line"><span className="lbl">Bank: </span>{profile.bankName}</div>
              <div className="line"><span className="lbl">IBAN: </span>{profile.iban.replace(/(.{4})/g, "$1 ").trim()}</div>
              <div className="line"><span className="lbl">BIC: </span>{profile.bic}</div>
            </div>
            <div>
              <div className="decl">{DECLARATION}</div>
              <div className="line"><span className="lbl">Unterschrift</span></div>
              <div className="sheet-box" />
              <div className="line">Dortmund, {dateDE(printDate)}</div>
            </div>
          </div>

          <table className="sheet-table">
            <colgroup>
              {COLS.map((w, k) => <col key={k} style={{ width: `${w}mm` }} />)}
            </colgroup>
            <thead>
              <tr className="idx">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, "", "", "", 12].map((n, k) => <th key={k}>{n}</th>)}
              </tr>
              <tr>
                <th rowSpan={3}>Datum</th>
                <th rowSpan={3}>Dienstgeschäft:</th>
                <th rowSpan={3}>Adresse des Abfahrtortes</th>
                <th rowSpan={3}>Adresse des Zielortes</th>
                <th rowSpan={3}>Mitgenommene Personen</th>
                <th rowSpan={3}>Kilometer der Mitnahme</th>
                <th rowSpan={3}>Entschädigung für die Mitnahme von Personen</th>
                <th rowSpan={3}>Wegstrecke mit eigenem Kfz (km)</th>
                <th rowSpan={3}>Fahrten mit zweirädrigen Kfz und Fahrrad (km)</th>
                <th rowSpan={3}>Fahrtkosten ÖPNV (€)</th>
                <th colSpan={4}>Dauer der dienstlichen Tätigkeit</th>
                <th rowSpan={3}>Parkgebühren, Taxikosten, etc. (€)</th>
              </tr>
              <tr>
                <th colSpan={2}>Uhrzeit</th>
                <th rowSpan={2}>Dauer</th>
                <th rowSpan={2}>Aufwandsentschädigung (€)</th>
              </tr>
              <tr>
                <th>Beginn</th>
                <th>Ende</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: RATES.rowsPerPage }, (_, r) => {
                const v = page.visits[r];
                const c = page.rows[r];
                const go = v && onRowClick ? () => onRowClick(v.id.split("#")[0]) : undefined;
                return [
                  <tr
                    className={go ? "r1 sheet-link" : "r1"}
                    key={`${r}a`}
                    onClick={go}
                    tabIndex={go ? 0 : undefined}
                    aria-label={go ? `Besuch vom ${dateDE(v!.date)} im Durchgang öffnen` : undefined}
                    onKeyDown={go ? (e) => e.key === "Enter" && go() : undefined}
                  >
                    <td className="ctr" rowSpan={2}>{v ? dateDE(v.date) : ""}</td>
                    <td rowSpan={2}>{v?.purpose}</td>
                    <td className="addr">{v && addressLines(v.departure)[0]}</td>
                    <td className="addr">{v && addressLines(v.destination)[0]}</td>
                    <td className="ctr" rowSpan={2}>{v ? v.passengers : ""}</td>
                    <td className="num" rowSpan={2}>{v && v.passengers > 0 ? v.passengerKm : ""}</td>
                    <td className="num" rowSpan={2}>{c ? euro(c.passengerComp) : ""}</td>
                    <td className="num" rowSpan={2}>{c?.carKm || ""}</td>
                    <td className="num" rowSpan={2}>{c?.twoWheelerKm || ""}</td>
                    <td className="num" rowSpan={2}>{c ? euro(c.publicTransport) : ""}</td>
                    <td className="ctr" rowSpan={2}>{v?.startTime}</td>
                    <td className="ctr" rowSpan={2}>{v?.endTime}</td>
                    <td className="ctr" rowSpan={2}>{c ? duration(c.durationMin) : ""}</td>
                    <td className="num" rowSpan={2}>{c ? euro(c.allowance) : ""}</td>
                    <td className="num" rowSpan={2}>{c ? euro(c.other) : ""}</td>
                  </tr>,
                  <tr className={go ? "r2 sheet-link" : "r2"} key={`${r}b`} onClick={go}>
                    <td className="addr">{v && addressLines(v.departure)[1]}</td>
                    <td className="addr">{v && addressLines(v.destination)[1]}</td>
                  </tr>,
                ];
              })}
              <tr className="sum">
                <td colSpan={6} className="num">Summe der einzelnen Entschädigungen:</td>
                <td className="num">{money(page.totals.passengerComp)}</td>
                <td className="num">{page.totals.carKm || ""}</td>
                <td className="num">{page.totals.twoWheelerKm || ""}</td>
                <td className="num">{money(page.totals.publicTransport)}</td>
                <td colSpan={3} className="num">Aufwandvergütung für Dienstzeiten mehr als 8 Stunden:</td>
                <td className="num">{money(page.totals.allowance)}</td>
                <td className="num">{money(page.totals.other)}</td>
              </tr>
              <tr className="sum">
                <td colSpan={7} className="nb" />
                <td className="num">{money(page.totals.carAmount)}</td>
                <td className="num">{money(page.totals.twoWheelerAmount)}</td>
                <td colSpan={6} className="nb" />
              </tr>
              <tr className="sum">
                <td colSpan={10} className="nb" />
                <td colSpan={3} className="num">Auszahlungsbetrag:</td>
                <td colSpan={2} className="num">{money(page.totals.payout)} €</td>
              </tr>
            </tbody>
          </table>

          <div className="sheet-foot">
            <span>Anschrift: Otto-Hahn-Str. 37, 44227 Dortmund</span>
            <span>Tel.: 0231 725049-0 Fax: 0211 87565-108102</span>
            <span>poststelle-dortmund@zfsl.nrw.de</span>
          </div>
        </section>
        );
      })}
    </div>
  );
}
