import Link from "next/link";
import { HomeRedirect } from "@/components/HomeRedirect";
import { Welcome } from "@/components/Welcome";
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
          Reisefloh ist eine kostenlose Web-App für Fachleiterinnen und Fachleiter in NRW. Sie berechnet Entfernungen und Reisekosten für Unterrichtsbesuche und füllt das offizielle Abrechnungsformular aus. Eine Anmeldung ist nicht nötig; Ihre Daten bleiben auf Ihrem Gerät.{" "}
          <Link href="/ueber" className="underline">Mehr über Reisefloh</Link>
        </p>
      </section>
      <p className="text-xs text-muted-foreground">
        Optional: Verbinden Sie Ihren Google Kalender mit einem Klick, und Reisefloh findet Ihre Unterrichtsbesuche bereits in Ihrem Google-Kalender und importiert sie auf Wunsch, nur lesend. Die Daten bleiben in Ihrem Browser, werden nicht weitergegeben, nicht für Werbung oder KI-Training genutzt und nicht zur Erzeugung von Inhalten verwendet. Details in der{" "}
        <Link href="/datenschutz" className="underline">Datenschutzerklärung</Link>.
      </p>
    </div>
  );
}
