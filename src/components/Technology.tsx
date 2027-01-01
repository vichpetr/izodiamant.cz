import { Icons } from './Icons';
import Link from 'next/link';

export default function Technology() {
  const content = {
    h2: "Jak podřezáváme a izolujeme vlhké zdivo",
    h3: "Tři metody podle materiálu a tloušťky zdi",
    sub: "Podřezání a izolace vlhkého zdiva diamantovým lanem, řetězovou pilou a chemickou injektáží po celé ČR. Stejnou technikou nabízíme i samostatné diamantové řezání a řezání pilou. Rozsah prací, cenu, dopravu i prohlídku domluvíme individuálně.",
    tech1_title: "Diamantové lano",
    tech1_desc: "Tato technika umožňuje šetrné proříznutí zdiva a vytvoření přesné ložné spáry pro uložení nepropustné izolace i u těch nejnáročnějších materiálů.",
    tech1_features: ['Pro kámen, beton i smíšené zdivo', 'Milimetrová přesnost', 'Bez limitu tloušťky zdi'],
    tech1_href: '/sluzby/diamantove-lano',
    
    tech2_title: "Řetězová pila",
    tech2_desc: "Nejefektivnější způsob, jak trvale odizolovat cihelné zdivo. Přesný řez a okamžité vložení hydroizolace zajistí suchý domov v řádu dnů.",
    tech2_features: ['Ideální pro cihelné zdivo', 'Extrémně rychlý postup', 'Minimální zásah do provozu'],
    tech2_href: '/sluzby/retezova-pila',

    tech3_title: "Chemická injektáž",
    tech3_desc: "Do zdiva aplikujeme speciální injektážní krém, který uvnitř pórů vytvoří vodoodpudivou bariéru a zabrání dalšímu pronikání vody.",
    tech3_features: ['Bezhlučný proces', 'Vysoce účinné gely', 'Šetrné ke zdivu'],
    tech3_href: '/sluzby/chemicka-injektaz',
  };

  const technologies = [
    {
      icon: Icons.Gem,
      title: content.tech1_title,
      label: "Podřezání zdiva diamantovým lanem",
      description: content.tech1_desc,
      features: content.tech1_features,
      href: content.tech1_href,
    },
    {
      icon: Icons.Zap,
      title: content.tech2_title,
      label: "Podřezání zdiva řetězovou pilou",
      description: content.tech2_desc,
      features: content.tech2_features,
      href: content.tech2_href,
    },
    {
      icon: Icons.ShieldCheck,
      title: content.tech3_title,
      label: "Chemická injektáž zdiva",
      description: content.tech3_desc,
      features: content.tech3_features,
      href: content.tech3_href,
    }
  ];

  return (
    <section id="technologie" className="py-24 bg-white scroll-mt-20 relative">
      <div id="sluzby" className="scroll-mt-20 absolute top-0" />
      <div id="services" className="scroll-mt-20 absolute top-0" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="max-w-3xl mx-auto mb-20">
          <h2 className="text-3xl md:text-6xl font-black text-neutral-dark uppercase tracking-tight md:tracking-tighter italic mb-2 px-2">
            {content.h2}
          </h2>
          <h3 className="text-2xl md:text-3xl font-black text-primary-ink uppercase tracking-tight italic mb-6">
            {content.h3}
          </h3>
          <p className="text-lg text-neutral-dark/70 font-medium">
            {content.sub}
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8 text-left">
          {technologies.map((tech, index) => (
            <div
              key={index}
              className="bg-neutral-light p-10 rounded-2xl border-2 border-transparent hover:border-primary transition-all group flex flex-col h-full"
            >
              <div className="w-16 h-16 bg-primary flex items-center justify-center rounded-xl mb-8 transform group-hover:scale-110 group-hover:rotate-3 transition-transform shadow-lg shadow-primary/20">
                <tech.icon className="w-8 h-8 text-neutral-dark" />
              </div>
              <div className="text-2xl font-black text-neutral-dark mb-6 uppercase tracking-tight leading-tight">
                {tech.title}
              </div>
              <p className="text-base text-neutral-dark/70 mb-8 font-medium leading-relaxed">
                {tech.description}
              </p>
              <ul className="space-y-4 mb-10">
                {tech.features.map((feature, fIndex) => (
                  <li key={fIndex} className="flex items-center gap-3 text-base text-neutral-dark font-black uppercase tracking-wider">
                    <div className="w-2 h-2 bg-primary rounded-full shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
              
              <div className="mt-auto">
                <Link
                  href={tech.href}
                  className="inline-flex items-center gap-2 text-neutral-dark font-black uppercase tracking-widest text-base hover:text-primary-ink transition-colors group/link"
                >
                  {tech.label}
                  <Icons.ArrowRight className="w-4 h-4 shrink-0 group-hover/link:translate-x-1 transition-transform" />
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Doplňková služba mimo sanaci – bez přímého odkazu by ji zákazník nenašel. */}
        <div className="mt-8 text-left">
          <Link
            href="/sluzby/zednicke-a-obkladacske-prace"
            className="group block bg-neutral-dark rounded-2xl p-8 md:p-10 border-2 border-transparent hover:border-primary transition-all"
          >
            <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-10">
              <div className="w-16 h-16 bg-primary/15 flex items-center justify-center rounded-xl shrink-0">
                <Icons.Construction className="w-8 h-8 text-primary" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-black text-primary uppercase tracking-[0.25em] italic mb-2">Doplňková služba</div>
                <div className="text-2xl font-black text-white uppercase tracking-tight leading-tight mb-2">Zednické a obkladačské práce</div>
                <p className="text-base text-white/80 font-medium leading-relaxed max-w-2xl">
                  Zdění, omítky a štuky, betonáž, výkopy i pokládka obkladů a dlažby. Cena dohodou, působnost do cca 50 km od Nových Hradů.
                </p>
              </div>
              <span className="inline-flex items-center gap-2 text-white font-black uppercase tracking-widest text-base group-hover:text-primary transition-colors shrink-0">
                Více o službě
                <Icons.ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
            </div>
          </Link>
        </div>
      </div>
    </section>
  );
}
