import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Pizza, Plus } from 'lucide-react';
import { useCart } from '../../app/providers/CartProvider';
import type { ProductCardContractProps } from '../../customization/components/ComponentRegistry';
import { formatCurrency } from '../../utils/formatters';
import { fastTransition, popSpringTransition } from '../../customization/animations/presets';
import type { Product } from '../../types/domain';

function isFullBleedPhoto(url: string): boolean {
  return /\.(jpe?g|webp)(\?.*)?$/i.test(url) || url.includes('firebasestorage.googleapis.com');
}

function isSimpleQuickAddProduct(product: Product): boolean {
  return (
    product.sizes.length <= 1 &&
    !product.allowMultipleFlavors &&
    product.addons.length === 0 &&
    product.removableIngredients.length === 0
  );
}

export function DefaultProductCard({
  product,
  categoryName,
  onSelect,
  onQuickAdd,
}: ProductCardContractProps) {
  const [imgError, setImgError] = useState(false);
  const { lastAddedProductId } = useCart();
  const justAdded = lastAddedProductId === product.id;

  const minPrice =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.price))
      : product.basePrice;
  const fullBleed = isFullBleedPhoto(product.imageUrl);
  const canQuickAdd = Boolean(onQuickAdd && product.available && isSimpleQuickAddProduct(product));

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
          className={`aspect-[4/3] w-full bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 flex items-center justify-center overflow-hidden relative ${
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
              <Pizza className="w-10 h-10 text-[var(--color-primary,#F97316)]" />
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

      <div className="px-5 pb-5 pt-3 flex items-center justify-between gap-3 border-t border-stone-100 dark:border-stone-800/80">
        <div>
          <span className="block text-[11px] text-[#78716C]">
            {product.sizes.length > 1 ? 'A partir de' : 'Valor'}
          </span>
          <span className="text-base font-semibold text-[#292524] dark:text-stone-100 font-mono-tabular">
            {formatCurrency(minPrice)}
          </span>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={popSpringTransition}
          disabled={!product.available}
          onClick={() => (canQuickAdd && onQuickAdd ? onQuickAdd(product) : onSelect(product))}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-lg text-xs font-semibold text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            justAdded
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)]'
          }`}
        >
          {justAdded ? (
            <>
              <Check className="w-3.5 h-3.5" />
              Adicionado
            </>
          ) : canQuickAdd ? (
            <>
              <Plus className="w-3.5 h-3.5" />
              Adicionar
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              Personalizar
            </>
          )}
        </motion.button>
      </div>
    </motion.article>
  );
}

export function HorizontalProductCard({
  product,
  categoryName,
  onSelect,
  onQuickAdd,
}: ProductCardContractProps) {
  const [imgError, setImgError] = useState(false);
  const { lastAddedProductId } = useCart();
  const justAdded = lastAddedProductId === product.id;

  const minPrice =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.price))
      : product.basePrice;
  const fullBleed = isFullBleedPhoto(product.imageUrl);
  const canQuickAdd = Boolean(onQuickAdd && product.available && isSimpleQuickAddProduct(product));

  return (
    <article className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex items-center gap-4 hover:shadow-sm transition-shadow">
      <button
        type="button"
        disabled={!product.available}
        onClick={() => product.available && onSelect(product)}
        className={`w-24 h-24 rounded-lg bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 shrink-0 flex items-center justify-center overflow-hidden relative cursor-pointer disabled:cursor-not-allowed ${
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
          <Pizza className="w-7 h-7 text-[var(--color-primary,#F97316)]" />
        )}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-xs text-[#78716C] truncate">
          {categoryName}
          {product.allowMultipleFlavors ? ` · Até ${product.maxFlavors} sabores` : ''}
        </p>
        <button
          type="button"
          disabled={!product.available}
          onClick={() => product.available && onSelect(product)}
          className="text-left block w-full cursor-pointer disabled:cursor-not-allowed"
        >
          <h3 className="text-base font-semibold text-[#292524] dark:text-stone-100 truncate">
            {product.name}
          </h3>
        </button>
        <p className="text-xs text-[#78716C] dark:text-stone-400 line-clamp-2">{product.description}</p>
        <div className="pt-1 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold font-mono-tabular text-[#292524] dark:text-stone-100">
            {formatCurrency(minPrice)}
          </span>
          <button
            type="button"
            disabled={!product.available}
            onClick={() => (canQuickAdd && onQuickAdd ? onQuickAdd(product) : onSelect(product))}
            className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-9 rounded-lg text-xs font-semibold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              justAdded
                ? 'bg-emerald-600'
                : 'bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)]'
            }`}
          >
            {!product.available ? (
              'Indisponível'
            ) : justAdded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Adicionado
              </>
            ) : canQuickAdd ? (
              <>
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </>
            ) : (
              'Escolher'
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
