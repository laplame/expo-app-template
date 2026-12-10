/** Tarjeta de producto de Útiles Online, estilo Pinterest (imagen de alto variable + precio). */
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { utilesProductImageUrl, utilesProductTitle, type UtilesProduct } from '../services/utilesOnlineApi';

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Alto de imagen variable (look Pinterest) determinado por el id — estable entre renders. */
export function utilesCardImageHeight(id: string): number {
  const steps = [120, 140, 160, 180, 150, 170];
  return steps[hashString(id) % steps.length];
}

const priceFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export default function UtilesProductCard({
  product,
  brand,
  quantityInCart = 0,
  onPress,
}: {
  product: UtilesProduct;
  brand: string;
  /** Si ya está en el carrito, se muestra un badge con la cantidad. */
  quantityInCart?: number;
  onPress: () => void;
}) {
  const imageUrl = utilesProductImageUrl(product);
  const title = utilesProductTitle(product);
  const price = typeof product.precio === 'number' ? product.precio : undefined;
  const imageHeight = utilesCardImageHeight(product._id);

  return (
    <Pressable onPress={onPress} style={styles.card}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={{ width: '100%', height: imageHeight }} resizeMode="cover" />
      ) : (
        <View style={[styles.imagePlaceholder, { height: imageHeight }]} />
      )}
      {quantityInCart > 0 ? (
        <View style={[styles.qtyBadge, { backgroundColor: brand }]}>
          <Text style={styles.qtyBadgeText}>{quantityInCart}</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {price != null ? (
          <Text style={[styles.price, { color: brand }]}>{priceFormatter.format(price)}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    backgroundColor: '#fff',
    overflow: 'hidden',
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  imagePlaceholder: { width: '100%', backgroundColor: '#f2f2f2' },
  qtyBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  qtyBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  body: { padding: 8 },
  title: { fontSize: 12, color: '#141414', lineHeight: 16 },
  price: { fontSize: 13, fontWeight: '700', marginTop: 4 },
});
