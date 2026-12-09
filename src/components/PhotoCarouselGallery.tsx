import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { useI18n } from '../i18n';

export interface GallerySlide {
  src: string;
  caption: string;
  subcaption: string;
  productSlug?: string;
}

const NEUROTIC_GALLERY_SLIDES: GallerySlide[] = [
  {
    src: '/assets/aistudio/7-RNF_5141_resized_657d723a.jpg',
    caption: 'Tropa NEURÓTIC · Drops & Bucket Hats',
    subcaption: 'Camisetas R$ 59,99 (2 por R$ 100) · Bucket Hat R$ 75',
    productSlug: 'chapeu-bucket-hat-neurotic-2020',
  },
  {
    src: '/assets/aistudio/5-RNF_5152_b29550e2.jpg',
    caption: 'Coroa N Preto & Racing Original',
    subcaption: 'Ensaio oficial NEURÓTIC Streetwear',
    productSlug: 'camiseta-neurotic-coroa-n-preto',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-56-01-585-edit_com.android.chrome_92bf10e6.jpg',
    caption: 'Bucket Hat NEURÓTIC Original 2020',
    subcaption: 'R$ 75,00 · Vermelho, Preto & Xadrez Bege',
    productSlug: 'chapeu-bucket-hat-neurotic-2020',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-56-33-278-edit_com.android.chrome_1705c2b0.jpg',
    caption: 'Splash NRC Vermelho & Bucket Vermelho',
    subcaption: 'Peça R$ 59,99 · Combo 2 por R$ 100,00',
    productSlug: 'camiseta-cropped-neurotic-splash-nrc-vermelho',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-57-02-437-edit_com.android.chrome_2d8237ae.jpg',
    caption: 'Coroa N Preto & Bucket Hat Preto',
    subcaption: 'Estampa frontal + brasão na manga',
    productSlug: 'camiseta-neurotic-coroa-n-preto',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-57-15-093-edit_com.android.chrome_1da05549.jpg',
    caption: 'Camiseta NEURÓTIC Original Racing',
    subcaption: 'R$ 59,99 · Combo 2 por R$ 100,00',
    productSlug: 'camiseta-neurotic-original-racing',
  },
  {
    src: '/assets/aistudio/IMG-20261126-WA0033_a48161f2.jpg',
    caption: 'Regata NEURÓTIC Coleção Verão NRC',
    subcaption: 'R$ 59,99 · Combo 2 por R$ 100,00',
    productSlug: 'regata-neurotic-colecao-verao-nrc',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-54-51-918-edit_com.android.chrome_7016ec19.jpg',
    caption: 'Linha Preta Coroa N & Splash Vermelho',
    subcaption: 'Da comunidade para o mundo · Desde 2020',
    productSlug: 'camiseta-neurotic-coroa-n-preto',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-57-31-411-edit_com.android.chrome_16a32721.jpg',
    caption: 'Bucket Hat Xadrez & Vermelho',
    subcaption: 'Patch Original Desde 2020 · R$ 75,00',
    productSlug: 'chapeu-bucket-hat-neurotic-2020',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-55-44-726-edit_com.android.chrome_d04064aa.jpg',
    caption: 'Monograma NRC Tricolor nas Costas',
    subcaption: 'Detalhe exclusivo linha NEURÓTIC Original',
    productSlug: 'camiseta-neurotic-original-racing',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-55-24-840-edit_com.android.chrome_49a75a78.jpg',
    caption: 'Racing Branco · Vista Traseira',
    subcaption: 'Caimento oversized & acabamento reforçado',
    productSlug: 'camiseta-neurotic-original-racing',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-56-44-287-edit_com.android.chrome_8b903e78.jpg',
    caption: 'Splash NRC Vermelho',
    subcaption: 'Arte gráfica urbana exclusiva NEURÓTIC',
    productSlug: 'camiseta-cropped-neurotic-splash-nrc-vermelho',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-54-16-859-edit_com.android.chrome_39616baa.jpg',
    caption: 'Sessão Streetwear · Brasil Connection',
    subcaption: 'Itararé/ES conectado ao mundo',
    productSlug: 'camiseta-neurotic-original-racing',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-56-18-259-edit_com.android.chrome_ed2a2b13.jpg',
    caption: 'Bucket Hat Vermelho & Splash NRC',
    subcaption: 'Streetwear autêntico NEURÓTIC 2020',
    productSlug: 'chapeu-bucket-hat-neurotic-2020',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-11-26-17-02-54-848-edit_com.android.chrome_c711006e.jpg',
    caption: 'Duo Bucket Hat · Grafite & Vermelho',
    subcaption: 'Patch NEURÓTIC Original · R$ 75,00',
    productSlug: 'chapeu-bucket-hat-neurotic-2020',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-55-08-033-edit_com.android.chrome_4df68d51.jpg',
    caption: 'Drop Feminino · Coroa N & Splash NRC',
    subcaption: 'Peça R$ 59,99 · Combo 2 por R$ 100,00',
    productSlug: 'camiseta-cropped-neurotic-splash-nrc-vermelho',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-03-12-54-33-373-edit_com.android.chrome_498448f7.jpg',
    caption: 'Conexão Rua · Tropa NEURÓTIC',
    subcaption: 'Do Espírito Santo para o mundo',
    productSlug: 'camiseta-neurotic-coroa-n-preto',
  },
];

interface PhotoCarouselGalleryProps {
  onSelectProductSlug: (slug: string) => void;
}

export const PhotoCarouselGallery: React.FC<PhotoCarouselGalleryProps> = ({ onSelectProductSlug }) => {
  const { t, tProduct } = useI18n();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const scrollToSlide = (idx: number) => {
    const wrapped = (idx + NEUROTIC_GALLERY_SLIDES.length) % NEUROTIC_GALLERY_SLIDES.length;
    setActiveIndex(wrapped);
    const el = trackRef.current;
    if (!el) return;
    const child = el.children[wrapped] as HTMLElement | undefined;
    if (child) {
      el.scrollTo({
        left: child.offsetLeft - el.offsetLeft,
        behavior: 'smooth',
      });
    }
  };

  const handleScrollSync = () => {
    const el = trackRef.current;
    if (!el || el.children.length === 0) return;
    const center = el.scrollLeft + el.clientWidth / 2;
    let closest = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const node = child as HTMLElement;
      const nodeCenter = node.offsetLeft - el.offsetLeft + node.offsetWidth / 2;
      const dist = Math.abs(nodeCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        closest = i;
      }
    });
    setActiveIndex(closest);
  };

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % NEUROTIC_GALLERY_SLIDES.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + NEUROTIC_GALLERY_SLIDES.length) % NEUROTIC_GALLERY_SLIDES.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex]);

  const currentLightboxSlide = lightboxIndex !== null ? NEUROTIC_GALLERY_SLIDES[lightboxIndex] : null;

  return (
    <div id="galeria-neurotic" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#666666]">{t.gallery_eyebrow}</p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-[#141414]">
            {t.gallery_title}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs font-semibold text-[#555555] tabular-nums">
            {String(activeIndex + 1).padStart(2, '0')} / {String(NEUROTIC_GALLERY_SLIDES.length).padStart(2, '0')}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollToSlide(activeIndex - 1)}
              aria-label="Foto anterior do carrossel"
              className="inline-flex h-10 w-10 items-center justify-center border border-[#E5E5E5] bg-white text-[#141414] hover:border-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollToSlide(activeIndex + 1)}
              aria-label="Próxima foto do carrossel"
              className="inline-flex h-10 w-10 items-center justify-center border border-[#E5E5E5] bg-white text-[#141414] hover:border-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Carousel Track */}
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={handleScrollSync}
          className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {NEUROTIC_GALLERY_SLIDES.map((slide, idx) => (
            <div
              key={slide.src}
              className="group relative w-[66%] sm:w-[40%] lg:w-[23.5%] shrink-0 snap-start border border-[#E5E5E5] bg-white flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#141414]"
            >
              <button
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="relative aspect-[3/4] w-full overflow-hidden bg-[#F5F5F5]"
                aria-label={`Ampliar foto: ${slide.caption}`}
              >
                <img
                  src={slide.src}
                  alt={slide.caption}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <span className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center border border-[#E5E5E5] bg-white/95 text-[#141414] opacity-85 group-hover:opacity-100">
                  <Expand className="h-3.5 w-3.5" />
                </span>
              </button>
              <div className="flex flex-1 items-center justify-between gap-2 border-t border-[#E5E5E5] p-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#141414] truncate">{tProduct(slide.caption)}</p>
                  <p className="text-[11px] text-[#666666] truncate">{slide.subcaption}</p>
                </div>
                {slide.productSlug && (
                  <button
                    type="button"
                    onClick={() => onSelectProductSlug(slide.productSlug!)}
                    className="shrink-0 border border-[#141414] px-2.5 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors whitespace-nowrap"
                  >
                    {t.gallery_see_piece}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dot Indicators */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
        {NEUROTIC_GALLERY_SLIDES.map((slide, idx) => (
          <button
            key={slide.src}
            type="button"
            onClick={() => scrollToSlide(idx)}
            aria-label={`Ir para foto ${idx + 1}`}
            className={`h-1.5 transition-all ${
              activeIndex === idx ? 'w-6 bg-[#141414]' : 'w-2 bg-[#D4D4D4] hover:bg-[#141414]'
            }`}
          />
        ))}
      </div>

      {/* Quick Thumbnail Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {NEUROTIC_GALLERY_SLIDES.map((slide, idx) => (
          <button
            key={`thumb-${slide.src}`}
            type="button"
            onClick={() => scrollToSlide(idx)}
            aria-label={`Selecionar foto ${idx + 1}: ${slide.caption}`}
            className={`h-14 w-11 shrink-0 overflow-hidden border bg-[#F5F5F5] transition-all ${
              activeIndex === idx ? 'border-2 border-[#141414] opacity-100' : 'border-[#E5E5E5] opacity-60 hover:opacity-100'
            }`}
          >
            <img src={slide.src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
          </button>
        ))}
      </div>

      {/* Fullscreen Darkroom Lightbox Modal */}
      {currentLightboxSlide && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col border border-white/20 bg-[#111114]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-white">{currentLightboxSlide.caption}</p>
                <p className="text-[11px] text-zinc-400">{currentLightboxSlide.subcaption}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-zinc-400 tabular-nums">
                  {lightboxIndex + 1} / {NEUROTIC_GALLERY_SLIDES.length}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Fechar galeria"
                  className="border border-white/20 p-1.5 text-zinc-300 hover:bg-white hover:text-[#111114]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex h-[68vh] items-center justify-center bg-[#09090B] p-3">
              <img
                src={currentLightboxSlide.src}
                alt={currentLightboxSlide.caption}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
              />
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex(
                    (lightboxIndex - 1 + NEUROTIC_GALLERY_SLIDES.length) % NEUROTIC_GALLERY_SLIDES.length
                  )
                }
                aria-label="Foto anterior"
                className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center border border-white/30 bg-[#111114]/85 text-white hover:bg-white hover:text-[#111114]"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % NEUROTIC_GALLERY_SLIDES.length)}
                aria-label="Próxima foto"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center border border-white/30 bg-[#111114]/85 text-white hover:bg-white hover:text-[#111114]"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {currentLightboxSlide.productSlug && (
              <div className="flex justify-end border-t border-white/10 px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    const slug = currentLightboxSlide.productSlug!;
                    setLightboxIndex(null);
                    onSelectProductSlug(slug);
                  }}
                  className="bg-white px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#111114] hover:bg-zinc-200"
                >
                  {t.gallery_see_catalog}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
