import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowUpDown, Package, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProductFormDialog } from '@/components/dialogs/ProductFormDialog';
import { StockMovementDialog } from '@/components/dialogs/StockMovementDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { calculateProductStockMap } from '@/db/calculations';
import { db } from '@/db/database';
import type { Product } from '@/db/schemas';
import { formatPaiseToINR } from '@/lib/money';
import { formatMilliQuantity } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

export function InventoryScreen() {
  const { t } = useTranslation();
  const selectedProductId = useAppStore((s) => s.selectedProductId);
  const openProduct = useAppStore((s) => s.openProduct);

  const [search, setSearch] = useState('');
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [movementTarget, setMovementTarget] = useState<{
    product: Product;
    type: 'purchase_in' | 'adjustment_in' | 'adjustment_out';
  } | null>(null);

  const products = useLiveQuery(
    () => db.products.filter((p) => p.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const movements = useLiveQuery(
    () =>
      db.stock_movements
        .filter((m) => m.deleted_at === null)
        .reverse()
        .sortBy('created_at'),
    [],
    [],
  );

  const stockMap = useMemo(() => calculateProductStockMap(movements), [movements]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [products, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const selectedProductMovements = useMemo(() => {
    if (!selectedProduct) return [];
    return movements.filter((m) => m.product_id === selectedProduct.id);
  }, [movements, selectedProduct]);

  if (selectedProduct) {
    const currentStock = stockMap.get(selectedProduct.id) ?? 0;
    return (
      <div className="space-y-4">
        <Button type="button" variant="ghost" size="sm" onClick={() => openProduct(null)}>
          <ArrowLeft className="h-4 w-4" />
          <span>{t('customer.back')}</span>
        </Button>

        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selectedProduct.name}</h2>
                {selectedProduct.sku && (
                  <p className="text-xs text-slate-500">{selectedProduct.sku}</p>
                )}
              </div>
              <Badge
                variant={
                  currentStock <= 0
                    ? 'destructive'
                    : currentStock <= selectedProduct.low_stock_threshold_milli
                      ? 'amber'
                      : 'emerald'
                }
              >
                {currentStock <= 0
                  ? t('inventory.outOfStock')
                  : currentStock <= selectedProduct.low_stock_threshold_milli
                    ? t('inventory.lowStock')
                    : t('inventory.inStock')}
              </Badge>
            </div>

            <div className="flex items-baseline justify-between rounded-2xl bg-slate-50 p-3">
              <div>
                <p className="text-xs text-slate-500">{t('inventory.currentStock')}</p>
                <p className="text-2xl font-bold tabular-nums text-slate-900">
                  {formatMilliQuantity(currentStock)} {t(`units.${selectedProduct.unit}`)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">{t('inventory.sellingPrice')}</p>
                <p className="text-base font-bold tabular-nums text-teal-700">
                  {formatPaiseToINR(selectedProduct.unit_price_paise, { alwaysShowPaise: true })}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="emerald"
                size="sm"
                onClick={() =>
                  setMovementTarget({ product: selectedProduct, type: 'purchase_in' })
                }
              >
                <Plus className="h-4 w-4" />
                <span>{t('inventory.stockIn')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setMovementTarget({ product: selectedProduct, type: 'adjustment_out' })
                }
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>{t('inventory.adjustStock')}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t('inventory.movementHistory')}
          </h3>

          {selectedProductMovements.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center text-xs text-slate-500">
                {t('inventory.noMovements')}
              </CardContent>
            </Card>
          ) : (
            selectedProductMovements.map((mov) => (
              <Card key={mov.id}>
                <CardContent className="flex items-center justify-between gap-2 p-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      {t(`movementTypes.${mov.movement_type}`)}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {new Date(mov.created_at).toLocaleString()}
                      {mov.note ? ` · ${mov.note}` : ''}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-sm font-bold tabular-nums ${
                      mov.quantity_delta_milli > 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatMilliQuantity(mov.quantity_delta_milli, true)}{' '}
                    {t(`units.${selectedProduct.unit}`)}
                  </p>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <StockMovementDialog
          product={movementTarget?.product ?? null}
          defaultType={movementTarget?.type}
          onOpenChange={(open) => {
            if (!open) setMovementTarget(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t('inventory.title')}</h2>
          <p className="text-xs text-slate-500">{t('inventory.subtitle')}</p>
        </div>
        <Button type="button" size="sm" onClick={() => setProductDialogOpen(true)}>
          <Plus className="h-4 w-4" />
          <span>{t('inventory.addProduct')}</span>
        </Button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('inventory.searchProducts')}
          className="pl-10"
        />
      </div>

      {products.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 rounded-full bg-teal-50 p-3 text-teal-700">
              <Package className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">{t('inventory.emptyTitle')}</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">{t('inventory.emptySubtitle')}</p>
            <Button
              type="button"
              className="mt-4"
              size="sm"
              onClick={() => setProductDialogOpen(true)}
            >
              <Plus className="h-4 w-4" />
              <span>{t('inventory.addProduct')}</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredProducts.map((product) => {
            const stockMilli = stockMap.get(product.id) ?? 0;
            const isOut = stockMilli <= 0;
            const isLow = stockMilli <= product.low_stock_threshold_milli;

            return (
              <Card key={product.id}>
                <CardContent className="flex items-center justify-between gap-3 p-3.5">
                  <button
                    type="button"
                    onClick={() => openProduct(product.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-900">{product.name}</p>
                      {(isOut || isLow) && (
                        <Badge variant={isOut ? 'destructive' : 'amber'}>
                          {isOut ? t('inventory.outOfStock') : t('inventory.lowStock')}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {formatPaiseToINR(product.unit_price_paise, { alwaysShowPaise: true })} /{' '}
                      {t(`units.${product.unit}`)}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <p className="text-sm font-bold tabular-nums text-slate-900">
                        {formatMilliQuantity(stockMilli)} {t(`units.${product.unit}`)}
                      </p>
                      <p className="text-[10px] text-slate-500">{t('inventory.currentStock')}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t('inventory.stockIn')}
                      onClick={() => setMovementTarget({ product, type: 'purchase_in' })}
                    >
                      <Plus className="h-4 w-4 text-teal-700" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ProductFormDialog open={productDialogOpen} onOpenChange={setProductDialogOpen} />
      <StockMovementDialog
        product={movementTarget?.product ?? null}
        defaultType={movementTarget?.type}
        onOpenChange={(open) => {
          if (!open) setMovementTarget(null);
        }}
      />
    </div>
  );
}
