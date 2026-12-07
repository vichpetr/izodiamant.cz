import React from 'react';
import { Icons } from './Icons';

export default function AboutSection() {
  const points = [
    {
      title: "Odbornost a zkušenosti",
      text: "Specializujeme se na podřezání a sanaci vlhkého zdiva diamantovým lanem, řetězovou pilou a chemickou injektáží. Stejnou technikou nabízíme i samostatné diamantové řezání a řezání pilou. Postup volíme podle konkrétní zakázky a zkušeností z praxe."
    },
    {
      title: "Nejmodernější vybavení",
      text: "Disponujeme špičkovou technikou pro diamantové řezání i strojní podřezávání řetězovou pilou. Díky tomu jsme schopni pracovat čistě, rychle a s milimetrovou přesností i v náročných podmínkách."
    },
    {
      title: "Individuální přístup",
      text: "Každá stavba je unikátní. Proto vždy začínáme důkladnou prohlídkou objektu a diagnostikou příčin vlhkosti, na jejímž základě navrhneme technologii přímo na míru vašemu domu."
    },
    {
      title: "Záruka kvality",
      text: "Za svou prací si stojíme. Používáme pouze certifikované izolační materiály s ověřenou životností a na vloženou hydroizolaci poskytujeme zákonnou záruku. Naším cílem není jen 'oprava', ale trvalé odstranění příčiny vlhkosti."
    }
  ];

  return (
    <section aria-labelledby="about-heading" className="py-24 bg-neutral-dark text-white overflow-hidden relative">
      <div className="absolute top-0 right-0 w-1/2 h-full bg-primary/5 -skew-x-12 translate-x-32" />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="mb-12 max-w-3xl">
          <h2 id="about-heading" className="text-3xl md:text-5xl font-black uppercase tracking-tight md:tracking-tighter italic mb-8 leading-tight px-2">
            Proč svěřit sanaci <br />
            <span className="text-primary">vašeho domu nám?</span>
          </h2>
          <p className="text-base md:text-lg text-white/80 font-medium leading-relaxed px-2">
            <strong>Sanace a podřezávání zdiva</strong> je zásadní investicí do budoucnosti vaší nemovitosti. Vlhké zdivo nejen zhoršuje tepelně-izolační vlastnosti domu, ale vede k rozvoji plísní a postupné degradaci stavebních materiálů.
          </p>
        </div>
        <ul className="grid md:grid-cols-2 gap-x-12 gap-y-6 list-disc pl-6 mb-16 text-base md:text-lg text-white/80 font-medium leading-relaxed marker:text-primary">
          <li>
            <p>
              Naše firma se specializuje na kompletní odstranění těchto problémů pomocí certifikovaných technologií s dlouhou životností.
              Jsme ryze česká firma IZODIAMANT zaměřená na profesionální a <strong>komplexní řešení</strong> vlhkosti v objektech všech typů – od historických kamenných staveb přes rodinné domy ze smíšeného zdiva až po moderní průmyslové haly.
            </p>
          </li>
          <li>
            <p>
              Věříme, že každý dům si zaslouží spolehlivou ochranu s dlouhodobou životností: materiály, které vkládáme do zdiva, mají deklarovanou životnost přesahující 50 let. Podřezávání zdiva a sanacím vlhkého zdiva se věnujeme dlouhodobě a působíme po celé České republice.
            </p>
          </li>
          <li>
            <p>
              Chápeme, že vlhkost není jen estetický problém, ale vážná hrozba pro statiku domu a zdraví jeho obyvatel. Vzlínající vlhkost v konstrukcích způsobuje degradaci materiálů, vznik plísní a výrazně zvyšuje náklady na vytápění.
            </p>
          </li>
          <li>
            <p>
              Proto ke každé zakázce přistupujeme s maximální zodpovědností a využíváme postupy, které jsou prověřené dekádami v oboru sanací. Naše technologie, jako je <strong>podřezávání diamantovým lanem</strong> nebo strojní řezání řetězovou pilou, představují definitivní řešení pro suchý a bezpečný domov. Odborně podřezáváme a izolujeme vlhké zdivo. Vašemu domu vrátíme sucho a zdravé klima.
            </p>
          </li>
          <li>
            <p>
              Působíme po celém území České republiky – od Prahy přes Brno až po nejmenší obce. Díky naší mobilitě a vlastnímu strojovému parku jsme schopni realizovat zakázky v krátkých termínech a s garantovanou kvalitou.
            </p>
          </li>
          <li>
            <p>
              Orientační sazby slouží k předběžnému odhadu. Cenu zakázky, dopravu i prohlídku domluvíme individuálně předem. IZODIAMANT je synonymem pro suchý dům a zdravé bydlení.
            </p>
          </li>
        </ul>

        <ul className="grid sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {points.map((point, index) => (
            <li
              key={index}
              className="bg-white/5 p-8 rounded-2xl border border-white/10 hover:border-primary/30 transition-colors group"
            >
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center mb-6 group-hover:bg-primary transition-colors">
                <Icons.CheckCircle2 className="w-5 h-5 text-primary group-hover:text-neutral-dark" />
              </div>
              <h3 className="text-xl font-black uppercase italic mb-4 text-white group-hover:text-primary transition-colors">
                {point.title}
              </h3>
              <p className="text-base text-white/80 font-medium leading-relaxed">
                {point.text}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
