import React, { useEffect, useState } from 'react';
import { Percent, Plus, Sparkles, Tag, Trash2 } from 'lucide-react';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { couponsService } from '../../services/coupons/couponsService';
import { promotionsService } from '../../services/promotions/promotionsService';
import type { Combo, Coupon, Promotion, PromotionType } from '../../types/domain';
import { createId, formatCurrency } from '../../utils/formatters';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, Tabs } from '../../components/ui/Feedback';

type PromoSectionTab = 'combos' | 'promotions' | 'coupons';

const DAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function AdminPromotionsPage() {
  const { products, categories, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [tab, setTab] = useState<PromoSectionTab>('combos');
  const [combos, setCombos] = useState<Combo[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);

  const [editingCombo, setEditingCombo] = useState<Combo | null>(null);
  const [isNewCombo, setIsNewCombo] = useState(false);

  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [isNewPromo, setIsNewPromo] = useState(false);

  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [isNewCoupon, setIsNewCoupon] = useState(false);
  const [saving, setSaving] = useState(false);

  const couponsEnabled = isModuleActive('coupons');

  useEffect(() => {
    const uCombos = promotionsService.subscribeAdminCombos(setCombos);
    const uPromos = promotionsService.subscribeAdminPromotions(setPromotions);
    const uCoupons = couponsEnabled ? couponsService.subscribeAdminCoupons(setCoupons) : () => {};
    return () => {
      uCombos();
      uPromos();
      uCoupons();
    };
  }, [couponsEnabled]);

  const openNewCombo = () => {
    const first = products[0];
    setIsNewCombo(true);
    setEditingCombo({
      id: createId('cmb'),
      title: '',
      description: '',
      imageUrl: first?.imageUrl || '/images/pizza-suas-combo.jpg',
      items: first
        ? [
            {
              productId: first.id,
              productName: first.name,
              sizeId: first.sizes[0]?.id,
              sizeLabel: first.sizes[0]?.label || 'Grande',
              quantity: 1,
            },
          ]
        : [],
      regularPrice: first ? first.sizes[0]?.price || first.basePrice : 69.9,
      promoPrice: 54.9,
      active: true,
      maxUses: 200,
      usedCount: 0,
    });
  };

  const handleSaveCombo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCombo) return;
    setSaving(true);
    try {
      await promotionsService.saveCombo(editingCombo, isNewCombo);
      showToast({ tone: 'success', title: 'Combo salvo' });
      setEditingCombo(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar combo',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const openNewPromo = () => {
    setIsNewPromo(true);
    setEditingPromo({
      id: createId('prm'),
      name: '',
      description: '',
      type: 'percentage',
      value: 10,
      targetProductIds: [],
      targetCategoryIds: [],
      minOrderValue: 40,
      stackable: false,
      active: true,
      daysOfWeek: [],
      maxUses: 500,
      usedCount: 0,
    });
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPromo) return;
    setSaving(true);
    try {
      await promotionsService.savePromotion(editingPromo, isNewPromo);
      showToast({ tone: 'success', title: 'Promoção salva' });
      setEditingPromo(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar promoção',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const openNewCoupon = () => {
    setIsNewCoupon(true);
    setEditingCoupon({
      id: '',
      code: '',
      discountType: 'percentage',
      value: 10,
      minOrderValue: 30,
      maxUses: 100,
      usedCount: 0,
      active: true,
    });
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCoupon) return;
    setSaving(true);
    try {
      await couponsService.saveCoupon(editingCoupon, isNewCoupon);
      showToast({ tone: 'success', title: 'Cupom salvo' });
      setEditingCoupon(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar cupom',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Combos e Promoções
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Ofertas validadas automaticamente no servidor sem empilhamento indevido.
          </p>
        </div>

        <Button
          onClick={() => {
            if (tab === 'combos') openNewCombo();
            else if (tab === 'promotions') openNewPromo();
            else openNewCoupon();
          }}
        >
          <Plus className="w-4 h-4" />
          {tab === 'combos' ? 'Novo combo' : tab === 'promotions' ? 'Nova promoção' : 'Novo cupom'}
        </Button>
      </div>

      <Tabs
        items={[
          { id: 'combos', label: 'Combos', count: combos.length },
          { id: 'promotions', label: 'Promoções Automáticas', count: promotions.length },
          ...(couponsEnabled ? [{ id: 'coupons', label: 'Cupons', count: coupons.length }] : []),
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as PromoSectionTab)}
      />

      {tab === 'combos' && (
        combos.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title="Nenhum combo criado"
            description="Agrupe pizzas e bebidas com preço promocional exibido diretamente no cardápio."
          />
        ) : (
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {combos.map((combo) => (
              <div key={combo.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{combo.title}</span>
                    <Badge tone={combo.active ? 'success' : 'neutral'}>
                      {combo.active ? 'Ativo' : 'Pausado'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#78716C] mt-0.5">{combo.description}</p>
                  <p className="text-xs font-mono-tabular mt-1">
                    De <span className="line-through">{formatCurrency(combo.regularPrice)}</span> por{' '}
                    <strong className="text-[#EA580C]">{formatCurrency(combo.promoPrice)}</strong> · Usos:{' '}
                    {combo.usedCount}/{combo.maxUses}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsNewCombo(false);
                      setEditingCombo(combo);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void promotionsService.deleteCombo(combo.id)}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        )
      )}

      {tab === 'promotions' && (
        promotions.length === 0 ? (
          <EmptyState
            icon={<Percent className="w-5 h-5" />}
            title="Nenhuma promoção automática"
            description="Configure descontos por dia da semana, produto, categoria ou pedido mínimo."
          />
        ) : (
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {promotions.map((promo) => (
              <div key={promo.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{promo.name}</span>
                    <Badge tone={promo.active ? 'success' : 'neutral'}>
                      {promo.active ? 'Ativa' : 'Inativa'}
                    </Badge>
                    <Badge tone="info">
                      {promo.stackable ? 'Cumulativa' : 'Exclusiva'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    {promo.type === 'fixed'
                      ? `${formatCurrency(promo.value)} OFF`
                      : `${promo.value}% OFF`}{' '}
                    · Mín. {formatCurrency(promo.minOrderValue)} · Usos: {promo.usedCount}/{promo.maxUses}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsNewPromo(false);
                      setEditingPromo(promo);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void promotionsService.deletePromotion(promo.id)}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        )
      )}

      {tab === 'coupons' && (
        coupons.length === 0 ? (
          <EmptyState
            icon={<Tag className="w-5 h-5" />}
            title="Nenhum cupom criado"
            description="Crie cupons promocionais para aplicar descontos no carrinho e checkout."
          />
        ) : (
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {coupons.map((cp) => (
              <div key={cp.code} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-bold text-sm">{cp.code}</span>
                    <Badge tone={cp.active ? 'success' : 'neutral'}>
                      {cp.active ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    {cp.discountType === 'percentage' ? `${cp.value}% OFF` : `${formatCurrency(cp.value)} OFF`}{' '}
                    · Mín. {formatCurrency(cp.minOrderValue)} · Usos: {cp.usedCount}/{cp.maxUses}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsNewCoupon(false);
                      setEditingCoupon(cp);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void couponsService.deleteCoupon(cp.code)}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        )
      )}

      {/* Modal Combo */}
      <Modal
        open={Boolean(editingCombo)}
        onClose={() => setEditingCombo(null)}
        title={isNewCombo ? 'Criar combo' : 'Editar combo'}
        maxWidthClass="max-w-xl"
      >
        {editingCombo && (
          <form onSubmit={(e) => void handleSaveCombo(e)} className="p-6 space-y-4">
            <Input
              label="Título do combo"
              required
              minLength={2}
              value={editingCombo.title}
              onChange={(e) => setEditingCombo({ ...editingCombo, title: e.target.value })}
            />
            <Input
              label="Descrição"
              required
              minLength={2}
              value={editingCombo.description}
              onChange={(e) => setEditingCombo({ ...editingCombo, description: e.target.value })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Preço normal (R$)"
                type="number"
                step="0.01"
                value={String(editingCombo.regularPrice)}
                onChange={(e) =>
                  setEditingCombo({ ...editingCombo, regularPrice: Number(e.target.value) })
                }
              />
              <Input
                label="Preço do combo (R$)"
                type="number"
                step="0.01"
                value={String(editingCombo.promoPrice)}
                onChange={(e) =>
                  setEditingCombo({ ...editingCombo, promoPrice: Number(e.target.value) })
                }
              />
              <Input
                label="Limite de usos"
                type="number"
                value={String(editingCombo.maxUses)}
                onChange={(e) =>
                  setEditingCombo({ ...editingCombo, maxUses: Number(e.target.value) })
                }
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#78716C]">Itens incluídos no combo</p>
              {editingCombo.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-7">
                    <Select
                      value={it.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        if (!prod) return;
                        setEditingCombo({
                          ...editingCombo,
                          items: editingCombo.items.map((row, rIdx) =>
                            rIdx === idx
                              ? {
                                  ...row,
                                  productId: prod.id,
                                  productName: prod.name,
                                  sizeId: prod.sizes[0]?.id,
                                  sizeLabel: prod.sizes[0]?.label || 'Padrão',
                                }
                              : row
                          ),
                        });
                      }}
                      options={products.map((p) => ({ value: p.id, label: p.name }))}
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      min={1}
                      value={String(it.quantity)}
                      onChange={(e) =>
                        setEditingCombo({
                          ...editingCombo,
                          items: editingCombo.items.map((row, rIdx) =>
                            rIdx === idx ? { ...row, quantity: Number(e.target.value) || 1 } : row
                          ),
                        })
                      }
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={editingCombo.items.length <= 1}
                      onClick={() =>
                        setEditingCombo({
                          ...editingCombo,
                          items: editingCombo.items.filter((_, rIdx) => rIdx !== idx),
                        })
                      }
                    >
                      <Trash2 className="w-4 h-4 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const first = products[0];
                  if (!first) return;
                  setEditingCombo({
                    ...editingCombo,
                    items: [
                      ...editingCombo.items,
                      {
                        productId: first.id,
                        productName: first.name,
                        sizeId: first.sizes[0]?.id,
                        sizeLabel: first.sizes[0]?.label || 'Padrão',
                        quantity: 1,
                      },
                    ],
                  });
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar item
              </Button>
            </div>

            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editingCombo.active}
                onChange={(e) => setEditingCombo({ ...editingCombo, active: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              Combo ativo no cardápio
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingCombo(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar combo
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Promoção */}
      <Modal
        open={Boolean(editingPromo)}
        onClose={() => setEditingPromo(null)}
        title={isNewPromo ? 'Criar promoção' : 'Editar promoção'}
        maxWidthClass="max-w-xl"
      >
        {editingPromo && (
          <form onSubmit={(e) => void handleSavePromo(e)} className="p-6 space-y-4">
            <Input
              label="Nome da campanha"
              required
              minLength={2}
              value={editingPromo.name}
              onChange={(e) => setEditingPromo({ ...editingPromo, name: e.target.value })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Regra"
                value={editingPromo.type}
                onChange={(e) =>
                  setEditingPromo({ ...editingPromo, type: e.target.value as PromotionType })
                }
                options={[
                  { value: 'percentage', label: 'Percentual no pedido (%)' },
                  { value: 'fixed', label: 'Valor fixo no pedido (R$)' },
                  { value: 'product', label: 'Percentual por produto (%)' },
                  { value: 'category', label: 'Percentual por categoria (%)' },
                ]}
              />
              <Input
                label="Valor do desconto"
                type="number"
                step="0.01"
                required
                value={String(editingPromo.value)}
                onChange={(e) => setEditingPromo({ ...editingPromo, value: Number(e.target.value) })}
              />
              <Input
                label="Pedido mínimo (R$)"
                type="number"
                step="0.01"
                value={String(editingPromo.minOrderValue)}
                onChange={(e) =>
                  setEditingPromo({ ...editingPromo, minOrderValue: Number(e.target.value) })
                }
              />
            </div>

            {editingPromo.type === 'category' && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#78716C]">Categorias elegíveis</p>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => {
                    const active = editingPromo.targetCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() =>
                          setEditingPromo({
                            ...editingPromo,
                            targetCategoryIds: active
                              ? editingPromo.targetCategoryIds.filter((id) => id !== cat.id)
                              : [...editingPromo.targetCategoryIds, cat.id],
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                          active
                            ? 'border-[#F97316] bg-orange-50 text-[#EA580C]'
                            : 'border-[#E7E5E4] text-[#78716C]'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#78716C]">
                Dias da semana (deixe todos desmarcados para valer todos os dias)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DAY_NAMES.map((label, dayIdx) => {
                  const selected = editingPromo.daysOfWeek.includes(dayIdx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setEditingPromo({
                          ...editingPromo,
                          daysOfWeek: selected
                            ? editingPromo.daysOfWeek.filter((d) => d !== dayIdx)
                            : [...editingPromo.daysOfWeek, dayIdx],
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                        selected
                          ? 'border-[#F97316] bg-orange-50 text-[#EA580C]'
                          : 'border-[#E7E5E4] text-[#78716C]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingPromo.active}
                  onChange={(e) => setEditingPromo({ ...editingPromo, active: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
                Promoção ativa
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingPromo.stackable}
                  onChange={(e) => setEditingPromo({ ...editingPromo, stackable: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
                Permitir acumular com cupom
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingPromo(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar promoção
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Cupom */}
      <Modal
        open={Boolean(editingCoupon)}
        onClose={() => setEditingCoupon(null)}
        title={isNewCoupon ? 'Criar cupom' : 'Editar cupom'}
        maxWidthClass="max-w-md"
      >
        {editingCoupon && (
          <form onSubmit={(e) => void handleSaveCoupon(e)} className="p-6 space-y-4">
            <Input
              label="Código"
              required
              disabled={!isNewCoupon}
              value={editingCoupon.code}
              onChange={(e) =>
                setEditingCoupon({ ...editingCoupon, code: e.target.value.toUpperCase() })
              }
            />
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Tipo"
                value={editingCoupon.discountType}
                onChange={(e) =>
                  setEditingCoupon({
                    ...editingCoupon,
                    discountType: e.target.value as 'percentage' | 'fixed',
                  })
                }
                options={[
                  { value: 'percentage', label: 'Percentual (%)' },
                  { value: 'fixed', label: 'Fixo (R$)' },
                ]}
              />
              <Input
                label="Valor"
                type="number"
                step="0.01"
                required
                value={String(editingCoupon.value)}
                onChange={(e) =>
                  setEditingCoupon({ ...editingCoupon, value: Number(e.target.value) })
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Mínimo (R$)"
                type="number"
                step="0.01"
                value={String(editingCoupon.minOrderValue)}
                onChange={(e) =>
                  setEditingCoupon({ ...editingCoupon, minOrderValue: Number(e.target.value) })
                }
              />
              <Input
                label="Máx. de usos"
                type="number"
                value={String(editingCoupon.maxUses)}
                onChange={(e) =>
                  setEditingCoupon({ ...editingCoupon, maxUses: Number(e.target.value) })
                }
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editingCoupon.active}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, active: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              Cupom ativo
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingCoupon(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
