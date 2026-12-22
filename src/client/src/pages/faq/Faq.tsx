import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { ChevronDown, HelpCircle, Home } from "lucide-react"
import { Button } from "@/components/ui/button"

const FAQ_ITEM_IDS = ["1", "2", "3", "4", "5", "6", "7"] as const

export default function FaqPage() {
    const { t } = useTranslation("common")

    return (
        <section className="mx-auto mt-24 mb-16 max-w-3xl px-4 sm:px-6">
            <header className="mb-8 border-b border-white/10 pb-6">
                <div className="mb-3 inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-primary">
                    <HelpCircle className="size-5" />
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground">{t("faq.title")}</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">{t("faq.subtitle")}</p>
            </header>

            <div className="space-y-3">
                {FAQ_ITEM_IDS.map((id, idx) => {
                    const q = t(`faq.items.${id}.q`)
                    const a = t(`faq.items.${id}.a`)
                    return (
                        <details
                            key={id}
                            open={idx === 0}
                            className="group rounded-2xl border border-white/10 bg-card/60 px-5 py-4 backdrop-blur-sm transition-colors open:border-white/20 open:bg-card/80"
                        >
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground sm:text-base [&::-webkit-details-marker]:hidden">
                                <span>{q}</span>
                                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
                            </summary>
                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
                        </details>
                    )
                })}
            </div>

            <div className="mt-10 flex justify-center">
                <Button asChild variant="outline" className="border-white/15 bg-white/5 hover:bg-white/10">
                    <Link to="/">
                        <Home className="mr-2 size-4" />
                        {t("faq.backHome")}
                    </Link>
                </Button>
            </div>
        </section>
    )
}
