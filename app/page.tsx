import { HomeRedirect } from "@/components/HomeRedirect";
import { Welcome } from "@/components/Welcome";
import { GoogleDataNotice } from "@/components/GoogleDataNotice";
import { FeatureShowcase } from "@/components/FeatureShowcase";

export default function Home() {
  return (
    <div className="mx-auto grid max-w-3xl gap-8">
      <HomeRedirect />
      <Welcome />
      <FeatureShowcase />
      <section className="grid gap-2 text-sm">
        <h2 className="font-medium">Wofür ist Reisefloh?</h2>
        <p>
          Reisefloh ist eine kostenlose Web-App für Fachleiterinnen und Fachleiter in NRW. Sie berechnet Entfernungen und Reisekosten für Unterrichtsbesuche und füllt das offizielle Abrechnungsformular aus. Eine Anmeldung ist nicht nötig; Ihre Daten bleiben auf Ihrem Gerät.
        </p>
      </section>
      <GoogleDataNotice />
    </div>
  );
}
