/**
 * Sección "Papelería y Herramientas" en Tiendas (MallOrderScreen): catálogo de Útiles Online
 * (www.utiles.online) pintado como grid de 2 columnas estilo Pinterest, con carrito local
 * (ver services/storage.ts getUtilesCart/setUtilesCart) — su conteo alimenta el banner
 * "ya estamos procesando tu pedido" en HomeScreen y el botón flotante de carrito en Tiendas.
 * El carrito y su modal se controlan desde MallOrderScreen (botón flotante fuera del scroll);
 * ver props cartOpen/onCartOpenChange/onCartCountChange.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  getUtilesCategories,
  getUtilesProducts,
  utilesProductImageUrl,
  utilesProductTitle,
  type UtilesProduct,
} from '../services/utilesOnlineApi';
import { getUtilesCart, setUtilesCart, type UtilesCart } from '../services/storage';
import utilesMostWanted from '../data/utilesMostWanted.json';
import UtilesProductCard from './UtilesProductCard';

const PAGE_SIZE = 20;
const MOST_WANTED_KEYWORDS: string[] = utilesMostWanted.keywords;

const priceFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function isMostWanted(product: UtilesProduct): boolean {
  const title = normalizeText(utilesProductTitle(product));
  return MOST_WANTED_KEYWORDS.some((kw) => title.includes(normalizeText(kw)));
}

/** Fisher-Yates — no muta el array de entrada. */
function shuffle<T>(items: T[]): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export default function UtilesOnlineSection({
  brand,
  language,
  cartOpen,
  onCartOpenChange,
  onCartCountChange,
}: {
  brand: string;
  language: 'es' | 'en';
  /** Visibilidad del modal de carrito, controlada por MallOrderScreen (botón flotante fuera del scroll). */
  cartOpen: boolean;
  onCartOpenChange: (open: boolean) => void;
  /** Se llama cada vez que cambia el conteo total de piezas en el carrito. */
  onCartCountChange?: (count: number) => void;
}) {
  const es = language === 'es';
  const t = es
    ? {
        title: 'Papelería y Herramientas',
        subtitle: 'Catálogo de Útiles Online.',
        all: 'Todo',
        loadMore: 'Cargar más',
        loading: 'Cargando…',
        empty: 'No hay productos disponibles.',
        error: 'No se pudo cargar el catálogo.',
        close: 'Cerrar',
        addToCart: 'Agregar al carrito',
        yourCart: 'Tu carrito',
        emptyCart: 'Tu carrito está vacío.',
        total: 'Total',
        clearCart: 'Vaciar carrito',
        searchPlaceholder: 'Buscar productos…',
        noResults: 'Sin resultados para tu búsqueda.',
      }
    : {
        title: 'Stationery & Tools',
        subtitle: 'Útiles Online catalog.',
        all: 'All',
        loadMore: 'Load more',
        loading: 'Loading…',
        empty: 'No products available.',
        error: 'Could not load the catalog.',
        close: 'Close',
        addToCart: 'Add to cart',
        yourCart: 'Your cart',
        emptyCart: 'Your cart is empty.',
        total: 'Total',
        clearCart: 'Clear cart',
        searchPlaceholder: 'Search products…',
        noResults: 'No results for your search.',
      };

  const [allProducts, setAllProducts] = useState<UtilesProduct[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<UtilesProduct | null>(null);

  const [cart, setCart] = useState<UtilesCart>({ items: {} });

  useFocusEffect(
    useCallback(() => {
      void getUtilesCart().then((loaded) => {
        setCart(loaded);
        const count = Object.values(loaded.items).reduce((sum, it) => sum + it.quantity, 0);
        onCartCountChange?.(count);
      });
      // onCartCountChange se omite a propósito: solo nos interesa el valor al momento del focus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  useEffect(() => {
    void getUtilesCategories().then((res) => {
      if (res.ok) setCategories(res.categories);
    });
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    void getUtilesProducts({ categoria: activeCategory ?? undefined }).then((res) => {
      setLoading(false);
      if (!res.ok) {
        setError(res.error ?? null);
        return;
      }
      setAllProducts(res.products);
      setDisplayCount(PAGE_SIZE);
    });
  }, [activeCategory]);

  // Más buscados (según src/data/utilesMostWanted.json) primero, el resto en orden aleatorio —
  // se recalcula solo cuando cambia el catálogo cargado, no en cada render.
  const orderedProducts = useMemo(() => {
    const mostWanted = allProducts.filter(isMostWanted);
    const rest = shuffle(allProducts.filter((p) => !isMostWanted(p)));
    return [...mostWanted, ...rest];
  }, [allProducts]);

  const searchActive = searchQuery.trim().length > 0;

  const searchResults = useMemo(() => {
    if (!searchActive) return [];
    const needle = normalizeText(searchQuery.trim());
    return allProducts.filter((p) => {
      const title = normalizeText(utilesProductTitle(p));
      const desc = normalizeText(p.descripcion ?? '');
      return title.includes(needle) || desc.includes(needle);
    });
  }, [searchActive, searchQuery, allProducts]);

  const products = searchActive ? searchResults : orderedProducts.slice(0, displayCount);
  const hasMore = !searchActive && orderedProducts.length > displayCount;

  const loadMore = useCallback(() => {
    setDisplayCount((c) => c + PAGE_SIZE);
  }, []);

  // El endpoint GET /api/products/:id también está roto (siempre regresa el primer producto del
  // catálogo sin importar el id) — confirmado en vivo con curl. En vez de volver a pedirlo, usamos
  // directamente el objeto que ya tenemos del grid.
  const openProduct = useCallback((product: UtilesProduct) => {
    setSelectedProduct(product);
  }, []);

  const persistCart = useCallback(
    (next: UtilesCart) => {
      setCart(next);
      void setUtilesCart(next);
      const count = Object.values(next.items).reduce((sum, it) => sum + it.quantity, 0);
      onCartCountChange?.(count);
    },
    [onCartCountChange]
  );

  const addToCart = useCallback(
    (product: UtilesProduct) => {
      const existing = cart.items[product._id];
      const next: UtilesCart = {
        items: {
          ...cart.items,
          [product._id]: {
            quantity: (existing?.quantity ?? 0) + 1,
            title: utilesProductTitle(product),
            price: typeof product.precio === 'number' ? product.precio : undefined,
            image: utilesProductImageUrl(product),
          },
        },
      };
      persistCart(next);
    },
    [cart, persistCart]
  );

  const decrementCart = useCallback(
    (productId: string) => {
      const existing = cart.items[productId];
      if (!existing) return;
      const items = { ...cart.items };
      if (existing.quantity <= 1) {
        delete items[productId];
      } else {
        items[productId] = { ...existing, quantity: existing.quantity - 1 };
      }
      persistCart({ items });
    },
    [cart, persistCart]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      const items = { ...cart.items };
      delete items[productId];
      persistCart({ items });
    },
    [cart, persistCart]
  );

  /** Incrementa un item que ya está en el carrito usando su snapshot guardado (sin necesitar el UtilesProduct completo — para el modal del carrito, que solo tiene el snapshot). */
  const incrementCartItem = useCallback(
    (productId: string) => {
      const existing = cart.items[productId];
      if (!existing) return;
      persistCart({ items: { ...cart.items, [productId]: { ...existing, quantity: existing.quantity + 1 } } });
    },
    [cart, persistCart]
  );

  const clearCart = useCallback(() => persistCart({ items: {} }), [persistCart]);

  const cartEntries = Object.entries(cart.items);
  const cartTotal = cartEntries.reduce((sum, [, it]) => sum + (it.price ?? 0) * it.quantity, 0);
  const selectedQty = selectedProduct ? cart.items[selectedProduct._id]?.quantity ?? 0 : 0;

  // Dos columnas alternando por índice — look masonry sin medir layout real.
  const left = products.filter((_, i) => i % 2 === 0);
  const right = products.filter((_, i) => i % 2 === 1);

  return (
    <View>
      <Text style={[styles.sectionTitle, { color: brand }]}>{t.title}</Text>
      <Text style={styles.sectionSubtitle}>{t.subtitle}</Text>

      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.searchPlaceholder}
          placeholderTextColor="#9ca3af"
          style={styles.searchInput}
          autoCorrect={false}
        />
        {searchQuery.length > 0 ? (
          <Pressable onPress={() => setSearchQuery('')} style={styles.searchClear}>
            <Text style={styles.searchClearText}>✕</Text>
          </Pressable>
        ) : null}
      </View>

      {categories.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
          <Pressable
            onPress={() => setActiveCategory(null)}
            style={[styles.chip, activeCategory === null && { backgroundColor: brand, borderColor: brand }]}
          >
            <Text style={[styles.chipText, activeCategory === null && styles.chipTextOn]}>{t.all}</Text>
          </Pressable>
          {categories.map((c) => (
            <Pressable
              key={c}
              onPress={() => setActiveCategory(c)}
              style={[styles.chip, activeCategory === c && { backgroundColor: brand, borderColor: brand }]}
            >
              <Text style={[styles.chipText, activeCategory === c && styles.chipTextOn]} numberOfLines={1}>
                {c}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={brand} />
        </View>
      ) : error ? (
        <Text style={styles.errorText}>{t.error}</Text>
      ) : products.length === 0 ? (
        <Text style={styles.emptyText}>{searchActive ? t.noResults : t.empty}</Text>
      ) : (
        <>
          <View style={styles.grid}>
            <View style={styles.column}>
              {left.map((p) => (
                <UtilesProductCard
                  key={p._id}
                  product={p}
                  brand={brand}
                  quantityInCart={cart.items[p._id]?.quantity ?? 0}
                  onPress={() => openProduct(p)}
                />
              ))}
            </View>
            <View style={styles.column}>
              {right.map((p) => (
                <UtilesProductCard
                  key={p._id}
                  product={p}
                  brand={brand}
                  quantityInCart={cart.items[p._id]?.quantity ?? 0}
                  onPress={() => openProduct(p)}
                />
              ))}
            </View>
          </View>
          {hasMore ? (
            <Pressable onPress={loadMore} style={[styles.loadMoreBtn, { borderColor: brand }]}>
              <Text style={[styles.loadMoreText, { color: brand }]}>{t.loadMore}</Text>
            </Pressable>
          ) : null}
        </>
      )}

      {/* Detalle de producto + agregar al carrito */}
      <Modal
        visible={selectedProduct !== null}
        animationType="slide"
        onRequestClose={() => setSelectedProduct(null)}
        transparent
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {!selectedProduct ? null : (
              <ScrollView>
                {utilesProductImageUrl(selectedProduct) ? (
                  <Image
                    source={{ uri: utilesProductImageUrl(selectedProduct) }}
                    style={{ width: '100%', height: 220 }}
                    resizeMode="cover"
                  />
                ) : null}
                <View style={{ padding: 16 }}>
                  <Text style={styles.detailTitle}>{utilesProductTitle(selectedProduct)}</Text>
                  {typeof selectedProduct.precio === 'number' ? (
                    <Text style={[styles.detailPrice, { color: brand }]}>{priceFormatter.format(selectedProduct.precio)}</Text>
                  ) : null}
                  {selectedProduct.descripcion ? (
                    <Text style={styles.detailDescription}>{selectedProduct.descripcion}</Text>
                  ) : null}

                  <View style={styles.stepperRow}>
                    {selectedQty > 0 ? (
                      <>
                        <Pressable
                          onPress={() => decrementCart(selectedProduct._id)}
                          style={[styles.stepperBtn, { borderColor: brand }]}
                        >
                          <Text style={[styles.stepperBtnText, { color: brand }]}>−</Text>
                        </Pressable>
                        <Text style={styles.stepperQty}>{selectedQty}</Text>
                        <Pressable
                          onPress={() => addToCart(selectedProduct)}
                          style={[styles.stepperBtn, { borderColor: brand }]}
                        >
                          <Text style={[styles.stepperBtnText, { color: brand }]}>+</Text>
                        </Pressable>
                      </>
                    ) : (
                      <Pressable
                        onPress={() => addToCart(selectedProduct)}
                        style={[styles.addToCartBtn, { backgroundColor: brand }]}
                      >
                        <Text style={styles.addToCartText}>{t.addToCart}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </ScrollView>
            )}
            <Pressable onPress={() => setSelectedProduct(null)} style={[styles.closeBtn, { backgroundColor: brand }]}>
              <Text style={styles.closeBtnText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Carrito — visibilidad controlada por MallOrderScreen (botón flotante) */}
      <Modal visible={cartOpen} animationType="slide" onRequestClose={() => onCartOpenChange(false)} transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={{ padding: 16 }}>
              <Text style={styles.detailTitle}>{t.yourCart}</Text>
            </View>
            {cartEntries.length === 0 ? (
              <Text style={styles.emptyText}>{t.emptyCart}</Text>
            ) : (
              <ScrollView style={{ paddingHorizontal: 16 }}>
                {cartEntries.map(([id, item]) => (
                  <View key={id} style={styles.cartRow}>
                    {item.image ? (
                      <Image source={{ uri: item.image }} style={styles.cartRowImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.cartRowImage, { backgroundColor: '#f2f2f2' }]} />
                    )}
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.cartRowTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      {item.price != null ? (
                        <Text style={[styles.cartRowPrice, { color: brand }]}>{priceFormatter.format(item.price)}</Text>
                      ) : null}
                    </View>
                    <View style={styles.stepperRow}>
                      <Pressable onPress={() => decrementCart(id)} style={[styles.stepperBtn, { borderColor: brand }]}>
                        <Text style={[styles.stepperBtnText, { color: brand }]}>−</Text>
                      </Pressable>
                      <Text style={styles.stepperQty}>{item.quantity}</Text>
                      <Pressable onPress={() => incrementCartItem(id)} style={[styles.stepperBtn, { borderColor: brand }]}>
                        <Text style={[styles.stepperBtnText, { color: brand }]}>+</Text>
                      </Pressable>
                    </View>
                    <Pressable onPress={() => removeFromCart(id)} style={styles.removeBtn}>
                      <Text style={styles.removeBtnText}>✕</Text>
                    </Pressable>
                  </View>
                ))}
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>{t.total}</Text>
                  <Text style={[styles.totalValue, { color: brand }]}>{priceFormatter.format(cartTotal)}</Text>
                </View>
                <Pressable onPress={clearCart} style={styles.clearCartBtn}>
                  <Text style={styles.clearCartText}>{t.clearCart}</Text>
                </Pressable>
              </ScrollView>
            )}
            <Pressable onPress={() => onCartOpenChange(false)} style={[styles.closeBtn, { backgroundColor: brand }]}>
              <Text style={styles.closeBtnText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 2 },
  sectionSubtitle: { fontSize: 13, color: '#6b7280', marginBottom: 10 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f7f7f8',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  searchIcon: { fontSize: 14, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 14, color: '#141414', paddingVertical: 10 },
  searchClear: { padding: 4, marginLeft: 4 },
  searchClearText: { color: '#8b9098', fontSize: 14 },
  chipsRow: { marginBottom: 10 },
  chip: {
    backgroundColor: '#f7f7f8',
    borderWidth: 1,
    borderColor: '#f7f7f8',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    maxWidth: 180,
  },
  chipText: { fontSize: 12, color: '#141414' },
  chipTextOn: { color: '#fff', fontWeight: '600' },
  grid: { flexDirection: 'row', gap: 10 },
  column: { flex: 1 },
  center: { paddingVertical: 24, alignItems: 'center' },
  errorText: { fontSize: 13, color: '#b00020', textAlign: 'center', paddingVertical: 12 },
  emptyText: { fontSize: 13, color: '#8b9098', textAlign: 'center', paddingVertical: 12 },
  loadMoreBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  loadMoreText: { fontSize: 14, fontWeight: '600' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  detailTitle: { fontSize: 17, fontWeight: '700', color: '#141414' },
  detailPrice: { fontSize: 18, fontWeight: '800', marginTop: 6 },
  detailDescription: { fontSize: 14, color: '#4b5160', lineHeight: 20, marginTop: 10 },
  closeBtn: { margin: 16, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  closeBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: { fontSize: 18, fontWeight: '700' },
  stepperQty: { fontSize: 15, fontWeight: '700', minWidth: 20, textAlign: 'center' },
  addToCartBtn: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 20 },
  addToCartText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  cartRowImage: { width: 48, height: 48, borderRadius: 8 },
  cartRowTitle: { fontSize: 13, color: '#141414' },
  cartRowPrice: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  removeBtn: { marginLeft: 10, padding: 4 },
  removeBtnText: { color: '#8b9098', fontSize: 14 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  totalLabel: { fontSize: 15, fontWeight: '700', color: '#141414' },
  totalValue: { fontSize: 17, fontWeight: '800' },
  clearCartBtn: { alignItems: 'center', paddingVertical: 10, marginBottom: 10 },
  clearCartText: { color: '#b00020', fontSize: 13, fontWeight: '600' },
});
