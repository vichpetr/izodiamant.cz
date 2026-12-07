'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export interface HeroPhotoItem {
  id: string;
  src: string;
  alt: string;
  title: string;
}

export const HERO_PHOTO_INTERVAL_MS = 25_000;

const SIZES =
  '(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) calc(100vw - 48px), (max-width: 1279px) calc((100vw - 112px) / 2), 584px';

function randomOther(count: number, current: number): number {
  if (count < 2) return current;
  const next = Math.floor(Math.random() * (count - 1));
  return next >= current ? next + 1 : next;
}

export default function HeroPhoto({ photos }: { photos: HeroPhotoItem[] }) {
  const [shown, setShown] = useState(0);
  // Další fotka se načítá skrytá nad aktuální a ukáže se až po načtení, takže
  // popisek ani rámeček nikdy neukazují fotku, která ještě není vidět.
  const [pending, setPending] = useState<number | null>(null);
  const [fadingIn, setFadingIn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const cancelPending = () => {
    setPending(null);
    setFadingIn(false);
  };

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReducedMotion(query.matches);
      if (query.matches) cancelPending();
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const rotating = photos.length > 1 && !paused && !reducedMotion;

  useEffect(() => {
    if (!rotating || pending !== null) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setPending(randomOther(photos.length, shown));
    }, HERO_PHOTO_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [rotating, pending, shown, photos.length]);

  const photo = photos[shown];
  if (!photo) return null;

  const finish = () => {
    if (pending === null) return;
    setShown(pending);
    setPending(null);
    setFadingIn(false);
  };

  const layers = pending === null ? [shown] : [shown, pending];

  return (
    <figure className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-neutral-dark/5 lg:self-center">
      {layers.map((index) => {
        const isPending = index === pending;
        return (
          <Image
            key={photos[index].src}
            src={photos[index].src}
            alt={isPending ? '' : photos[index].alt}
            aria-hidden={isPending || undefined}
            width={1600}
            height={1200}
            sizes={SIZES}
            priority={index === 0 && pending === null && shown === 0}
            onLoad={isPending ? () => setFadingIn(true) : undefined}
            onError={isPending ? () => setPending(null) : undefined}
            onAnimationEnd={isPending ? finish : undefined}
            className={`absolute inset-0 h-full w-full object-cover ${isPending ? (fadingIn ? 'animate-hero-fade' : 'opacity-0') : ''}`}
          />
        );
      })}
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/60 to-transparent p-3 pt-10 text-left">
        <Link href={`/reference/${photo.id}`} className="text-sm font-bold text-white hover:underline">
          Realizace: {photo.title}
        </Link>
        {photos.length > 1 && !reducedMotion && (
          <button
            type="button"
            onClick={() => {
              if (!paused) cancelPending();
              setPaused(!paused);
            }}
            aria-pressed={paused}
            className="min-h-11 min-w-11 shrink-0 rounded-full bg-black/40 px-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-black/60"
          >
            {paused ? 'Přehrát' : 'Pozastavit'}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
