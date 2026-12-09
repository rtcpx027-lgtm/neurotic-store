import React, { useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';

interface HeaderProps {
  cartCount: number;
  favoritesCount: number;
  userName?: string;
  userRole?: 'customer' | 'admin';
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  onNavigateSection: (sectionId: string, filterPreset?: string) => void;
  onOpenSearch: () => void;
  onOpenAccount: (initialTab?: string) => void;
  onOpenAdmin: () => void;
  onOpenCart: () => void;
  onOpenTracking: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  cartCount,
  favoritesCount,
  userName,
  userRole,
  searchQuery = '',
  onSearchChange,
  onNavigateSection,
  onOpenSearch,
  onOpenAccount,
  onOpenAdmin,
  onOpenCart,
  onOpenTracking,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLink = (sectionId: string, preset?: string) => {
    setMobileMenuOpen(false);
    onNavigateSection(sectionId, preset);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigateSection('catalogo');
  };

  return (
    <>
      {/* Desktop Top Utility Bar */}
      <div className="hidden lg:block border-b border-[#EDEDED] bg-white text-[11px] text-[#555555]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-8 py-2">
          <span className="tracking-wide">
            COMBO 2 POR <strong className="text-[#141414]">R$ 100,00</strong> · BUCKET HAT{' '}
            <strong className="text-[#141414]">R$ 75,00</strong> · BRASIL ↔ EUROPA
          </span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onOpenTracking}
              className="hover:text-[#141414] transition-colors whitespace-nowrap"
            >
              Rastrear Pedido
            </button>
            <button
              type="button"
              onClick={() => onOpenAccount('favorites')}
              className="inline-flex items-center gap-1 hover:text-[#141414] transition-colors whitespace-nowrap"
            >
              <Heart className="h-3 w-3" /> Favoritos ({favoritesCount})
            </button>
            <button
              type="button"
              onClick={() => onOpenAccount('overview')}
              className="inline-flex items-center gap-1 hover:text-[#141414] transition-colors whitespace-nowrap"
            >
              <User className="h-3 w-3" /> {userName ? userName.split(' ')[0] : 'Minha Conta'}
            </button>
            {userRole === 'admin' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="font-semibold text-[#141414] underline underline-offset-2 hover:opacity-75 whitespace-nowrap"
              >
                Painel Admin
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Compact Sticky Black Bar (matches Clean Store mobile header) */}
      <div className="sticky top-0 z-40 bg-[#141414] text-white lg:hidden">
        <div className="flex h-12 items-center justify-between px-4">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            className="inline-flex h-9 w-9 items-center justify-center text-white hover:opacity-75 transition-opacity"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAccount('favorites')}
              aria-label="Favoritos"
              className="relative inline-flex h-9 w-9 items-center justify-center text-white hover:opacity-75"
            >
              <Heart className="h-4 w-4" />
              {favoritesCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center bg-white px-0.5 text-[9px] font-bold text-[#141414] tabular-nums">
                  {favoritesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenAccount('overview')}
              aria-label="Minha Conta"
              className="inline-flex h-9 w-9 items-center justify-center text-white hover:opacity-75"
            >
              <User className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCart}
              aria-label="Meu Carrinho"
              className="inline-flex h-9 items-center gap-1.5 border border-white/25 px-2.5 text-xs font-bold text-white"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="tabular-nums">{cartCount}</span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/15 bg-[#141414] px-4 py-4 text-xs font-semibold uppercase tracking-wider text-white shadow-xl">
            <nav className="flex flex-col divide-y divide-white/10">
              <button type="button" onClick={() => handleLink('catalogo', 'todos')} className="py-2.5 text-left">
                Todos os Produtos
              </button>
              <button type="button" onClick={() => handleLink('galeria-neurotic')} className="py-2.5 text-left">
                Galeria de Fotos
              </button>
              <button type="button" onClick={() => handleLink('catalogo', 'lancamentos')} className="py-2.5 text-left">
                Lançamentos
              </button>
              <button type="button" onClick={() => handleLink('catalogo', 'camisetas')} className="py-2.5 text-left">
                Camisetas (2 por R$ 100)
              </button>
              <button type="button" onClick={() => handleLink('catalogo', 'acessorios')} className="py-2.5 text-left">
                Bucket Hats &amp; Acessórios
              </button>
              <button type="button" onClick={() => handleLink('historia')} className="py-2.5 text-left">
                Nossa História
              </button>
              <button type="button" onClick={() => handleLink('fidelidade')} className="py-2.5 text-left">
                Black Club Fidelidade
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenTracking();
                }}
                className="py-2.5 text-left"
              >
                Rastrear Pedido
              </button>
              {userRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="py-2.5 text-left text-zinc-300 underline"
                >
                  Painel Administrativo
                </button>
              )}
            </nav>
          </div>
        )}
      </div>

      {/* Main Centered Brand Lockup + Desktop Search & Cart Row */}
      <header className="bg-white border-b border-[#E5E5E5] lg:border-b-0">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-12 items-center gap-4 px-4 py-4 sm:px-8 lg:py-5">
          {/* Desktop Left Search Box */}
          <div className="hidden lg:block lg:col-span-4">
            <form onSubmit={handleSearchSubmit} className="relative max-w-xs">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  if (onSearchChange) onSearchChange(e.target.value);
                }}
                placeholder="Buscar..."
                className="w-full border border-[#E5E5E5] bg-white py-2.5 pl-3.5 pr-10 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
              />
              <button
                type="submit"
                onClick={() => {
                  if (!onSearchChange) onOpenSearch();
                }}
                aria-label="Buscar produtos"
                className="absolute right-0 top-0 bottom-0 inline-flex w-9 items-center justify-center text-[#555555] hover:text-[#141414]"
              >
                <Search className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* Center Brand Wordmark */}
          <div className="lg:col-span-4 flex flex-col items-center justify-center text-center">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex flex-col items-center group"
            >
              <div className="flex items-center gap-2">
                <img
                  src="/assets/aistudio/IMG-20261112-WA0018_fe662e20.jpg"
                  alt="Monograma NRTC NEURÓTIC"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 object-contain mix-blend-multiply shrink-0"
                />
                <span className="font-display text-2xl sm:text-[30px] font-extrabold tracking-[0.22em] text-[#141414] whitespace-nowrap">
                  NEURÓTIC
                </span>
              </div>
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.34em] text-[#666666]">
                STREETWEAR ORIGINAL
              </span>
            </a>
          </div>

          {/* Desktop Right Cart Button */}
          <div className="hidden lg:flex lg:col-span-4 justify-end">
            <button
              type="button"
              onClick={onOpenCart}
              aria-label="Meu Carrinho"
              className="inline-flex items-stretch border border-[#E5E5E5] bg-white text-xs font-bold uppercase tracking-wider text-[#141414] hover:border-[#141414] transition-colors"
            >
              <span className="inline-flex items-center justify-center bg-[#141414] px-3.5 py-2.5 text-white">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <span className="inline-flex items-center px-4 py-2.5 whitespace-nowrap tabular-nums">
                MEU CARRINHO ({cartCount})
              </span>
            </button>
          </div>

          {/* Mobile Search Input below Brand Wordmark */}
          <div className="lg:hidden">
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  if (onSearchChange) onSearchChange(e.target.value);
                }}
                placeholder="Buscar camiseta, bucket hat, SKU..."
                className="w-full border border-[#E5E5E5] bg-white py-2.5 pl-3.5 pr-10 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Buscar produtos"
                className="absolute right-0 top-0 bottom-0 inline-flex w-10 items-center justify-center text-[#555555] hover:text-[#141414]"
              >
                <Search className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Full-Width Centered Black Menu Bar (Desktop Sticky) */}
        <nav className="hidden lg:block sticky top-0 z-40 w-full bg-[#141414] text-white border-t border-[#141414]">
          <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-center gap-8 px-8 text-[11px] font-semibold uppercase tracking-[0.16em]">
            <button
              type="button"
              onClick={() => handleLink('catalogo', 'todos')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              TODOS
            </button>
            <button
              type="button"
              onClick={() => handleLink('galeria-neurotic')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              GALERIA
            </button>
            <button
              type="button"
              onClick={() => handleLink('catalogo', 'lancamentos')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              LANÇAMENTOS
            </button>
            <button
              type="button"
              onClick={() => handleLink('catalogo', 'camisetas')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              CAMISETAS
            </button>
            <button
              type="button"
              onClick={() => handleLink('catalogo', 'acessorios')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              BUCKET HAT &amp; ACESSÓRIOS
            </button>
            <button
              type="button"
              onClick={() => handleLink('historia')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              HISTÓRIA
            </button>
            <button
              type="button"
              onClick={() => handleLink('fidelidade')}
              className="hover:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
            >
              BLACK CLUB
            </button>
          </div>
        </nav>
      </header>
    </>
  );
};
