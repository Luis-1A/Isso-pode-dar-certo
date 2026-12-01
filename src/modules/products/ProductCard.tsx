import { useState } from 'react';
import { motion } from 'framer-motion';
import { Pizza, Plus } from 'lucide-react';
import type { ProductCardContractProps } from '../../customization/components/ComponentRegistry';
import { formatCurrency } from '../../utils/formatters';
import { fastTransition } from '../../customization/animations/presets';

function isFullBleedPhoto(url: string): boolean {
  return /\.(jpe?g|webp)(\?.*)?$/i.test(url);
}

export function DefaultProductCard({
  product,
  categoryName,
  onSelect,
}: ProductCardContractProps) {
  const [imgError, setImgError] = useState(false);
  const minPrice =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.price))
      : product.basePrice;
  const fullBleed = isFullBleedPhoto(product.imageUrl);

  return (
    <motion.article
      whileHover={{ y: -2 }}
      transition={fastTransition}
      className="group rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-md"
    >
      <button
        type="button"
        onClick={() => product.available && onSelect(product)}
        disabled={!product.available}
        className="text-left flex-1 flex flex-col cursor-pointer disabled:cursor-not-allowed"
      >
        <div
          className={`aspect-[4/3] w-full bg-[#FFF7ED] dark:bg-stone-800 flex items-center justify-center overflow-hidden relative ${
            fullBleed ? '' : 'p-5'
          }`}
        >
          {!imgError && product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`w-full h-full transition-transform duration-300 group-hover:scale-105 ${
                fullBleed ? 'object-cover' : 'object-contain'
              }`}
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-stone-400 gap-2 p-4 text-center">
              <Pizza className="w-10 h-10 text-[#F97316]" />
              <span className="text-xs font-medium">{product.name}</span>
            </div>
          )}
          {!product.available && (
            <div className="absolute inset-0 bg-stone-950/60 flex items-center justify-center">
              <span className="text-xs font-semibold text-white bg-stone-900 px-3 py-1 rounded-md">
                Indisponível hoje
              </span>
            </div>
          )}
        </div>

        <div className="p-5 flex-1 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs text-[#78716C] dark:text-stone-400">
            <span>{categoryName}</span>
            {product.allowMultipleFlavors && (
              <>
                <span aria-hidden="true">·</span>
                <span>Até {product.maxFlavors} sabores</span>
              </>
            )}
          </div>

          <h3 className="text-base font-semibold text-[#292524] dark:text-stone-100 leading-snug">
            {product.name}
          </h3>

          <p className="text-sm text-[#78716C] dark:text-stone-400 line-clamp-2 leading-relaxed">
            {product.description}
          </p>
        </div>
      </button>

      <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3 border-t border-stone-100 dark:border-stone-800/80">
        <div>
          <span className="block text-[11px] text-[#78716C]">A partir de</span>
          <span className="text-base font-semibold text-[#292524] dark:text-stone-100 font-mono-tabular">
            {formatCurrency(minPrice)}
          </span>
        </div>
        <button
          type="button"
          disabled={!product.available}
          onClick={() => onSelect(product)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F97316] text-white hover:bg-[#EA580C] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Personalizar
        </button>
      </div>
    </motion.article>
  );
}

export function HorizontalProductCard({
  product,
  categoryName,
  onSelect,
}: ProductCardContractProps) {
  const [imgError, setImgError] = useState(false);
  const minPrice =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.price))
      : product.basePrice;
  const fullBleed = isFullBleedPhoto(product.imageUrl);

  return (
    <article className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex items-center gap-4 hover:shadow-sm transition-shadow">
      <div
        className={`w-24 h-24 rounded-lg bg-[#FFF7ED] dark:bg-stone-800 shrink-0 flex items-center justify-center overflow-hidden ${
          fullBleed ? '' : 'p-2'
        }`}
      >
        {!imgError && product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`w-full h-full ${fullBleed ? 'object-cover' : 'object-contain'}`}
          />
        ) : (
          <Pizza className="w-7 h-7 text-[#F97316]" />
        )}
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-xs text-[#78716C] truncate">{categoryName}</p>
        <h3 className="text-base font-semibold text-[#292524] dark:text-stone-100 truncate">
          {product.name}
        </h3>
        <p className="text-xs text-[#78716C] dark:text-stone-400 line-clamp-2">{product.description}</p>
        <div className="pt-1 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold font-mono-tabular text-[#292524] dark:text-stone-100">
            {formatCurrency(minPrice)}
          </span>
          <button
            type="button"
            disabled={!product.available}
            onClick={() => onSelect(product)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F97316] text-white hover:bg-[#EA580C] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            {product.available ? 'Escolher' : 'Indisponível'}
          </button>
        </div>
      </div>
    </article>
  );
}
