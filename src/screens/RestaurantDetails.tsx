/* eslint-disable react-native/no-inline-styles */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { BlurView } from '@react-native-community/blur';
import {
  BadgePercent,
  ChevronRight,
  Circle,
  Clock3,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Triangle,
  X,
} from 'lucide-react-native';
import LinearGradient from 'react-native-linear-gradient';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, layout, typography } from '../constants/theme';
import Header from '../components/Header';
import { getRestaurantDetails } from '../redux/app/appAction';
import { useDispatch } from '../redux/store';
import { ImagePath } from '../constants/ImagePath';
import { IProduct, IRestaurantDetails, IVariant } from '../types';
import { Constant } from '../constants/Constant';
import { useCart } from '../hooks';
import PopupMessage from '../components/PopupMessage';
import Loader from '../components/Loader';
import FastImage from 'react-native-fast-image';
import socketService from '../utils/socket-service';
import { navigate, reset } from '../utils/navigationRef';
import { useNavigation } from '@react-navigation/native';

const SCREEN_HEIGHT = Dimensions.get('window').height;

const RestaurantDetails = (props: any) => {
  const dispatch = useDispatch();
  const navigation = useNavigation<any>();
  const shopId = props?.route?.params?.shopId || '';
  const safeAreaInstance = useSafeAreaInsets();

  const { cartValue, getCartQtyCount, addProduct, removeProduct } = useCart();
  const [isBarDismissed, setIsBarDismissed] = useState(false);

  const totalCartCount = useMemo(() => {
    if (!cartValue?.products || cartValue.products.length === 0) return 0;
    return cartValue.products.reduce(
      (acc: number, item: any) => acc + (item.quantity || 1),
      0,
    );
  }, [cartValue]);

  console.log('cartValue', cartValue);

  const prevCountRef = useRef(totalCartCount);
  useEffect(() => {
    if (totalCartCount > prevCountRef.current) {
      setIsBarDismissed(false);
    }
    prevCountRef.current = totalCartCount;
  }, [totalCartCount]);

  const isCartFloatingVisible = totalCartCount > 0 && !isBarDismissed;

  const [duplicateRestaurenProduct, setDuplicateRestaurenProduct] =
    useState<any>(null);

  const [selectedItem, setSelectedItem] = useState<IProduct | null>(null);
  const [selectedTempVariant, setSelectedTempVariant] =
    useState<IVariant | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const heroHeightRef = useRef<number>(0);

  // ── Custom bottom sheet animation (native driver → 60 fps) ──
  const SHEET_HEIGHT = SCREEN_HEIGHT * 0.5;
  const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;

  const snapOpen = () => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      overshootClamping: true,
      restDisplacementThreshold: 0.5,
      restSpeedThreshold: 0.5,
    }).start();
  };

  const snapClose = (onDone?: () => void) => {
    Animated.timing(translateY, {
      toValue: SHEET_HEIGHT,
      duration: 280,
      useNativeDriver: true,
    }).start(() => {
      setSheetVisible(false);
      setSelectedItem(null);
      setSelectedTempVariant(null);
      onDone?.();
    });
  };

  const sheetPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 4,
      onPanResponderGrant: () => {
        translateY.stopAnimation(val => {
          translateY.setOffset(val);
          translateY.setValue(0);
        });
      },
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        }
      },
      onPanResponderRelease: (_, gs) => {
        translateY.flattenOffset();
        if (gs.dy > 80 || gs.vy > 0.5) {
          snapClose();
        } else {
          snapOpen();
        }
      },
    }),
  ).current;

  const [shopDetails, setShopDetails] = useState<IRestaurantDetails | null>(
    null,
  );
  const [selectedCategory, setSelectedCategory] = useState<any>(null);

  const [searchText, setSearchText] = useState<any>(null);

  // ── Pagination ──────────────────────────────────────────────────────────
  const PAGE_SIZE = 10;
  // allProducts  → full list for the active category / search
  const [allProducts, setAllProducts] = useState<Array<IProduct>>([]);
  // displayedProducts → the slice currently rendered (grows by PAGE_SIZE on scroll)
  const [displayedProducts, setDisplayedProducts] = useState<Array<IProduct>>(
    [],
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [signatureDishes, setSignatureDishes] = useState<Array<IProduct>>([])

  /** Replace the full product list and reset to page 1 */
  const resetProducts = useCallback((products: IProduct[]) => {
    setAllProducts(products);
    setCurrentPage(1);
    setDisplayedProducts(products.slice(0, PAGE_SIZE));
  }, []);

  /** Append the next page of products */
  const loadMoreProducts = useCallback((all: IProduct[], page: number) => {
    const nextPage = page + 1;
    const nextSlice = all.slice(0, nextPage * PAGE_SIZE);
    if (nextSlice.length > page * PAGE_SIZE) {
      setIsLoadingMore(true);
      // Small timeout so the spinner is visible before the list expands
      setTimeout(() => {
        setDisplayedProducts(nextSlice);
        setCurrentPage(nextPage);
        setIsLoadingMore(false);
      }, 300);
    }
  }, []);

  // Keep a ref to avoid stale-closure in the scroll handler
  const allProductsRef = useRef<IProduct[]>([]);
  const currentPageRef = useRef(1);
  useEffect(() => {
    allProductsRef.current = allProducts;
  }, [allProducts]);
  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  /** Detect bottom-of-list and trigger loadMore */
  const handleScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const paddingToBottom = 40;
      const isCloseToBottom =
        layoutMeasurement.height + contentOffset.y >=
        contentSize.height - paddingToBottom;

      if (isCloseToBottom && !isLoadingMore) {
        loadMoreProducts(allProductsRef.current, currentPageRef.current);
      }
    },
    [isLoadingMore, loadMoreProducts],
  );

  // Legacy alias kept for backward compat with the rest of the file
  const filteredProducts = displayedProducts;

  useEffect(() => {
    if (shopId) {
      handleGetRestaurantDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId]);

  const handleGetRestaurantDetails = () => {
    dispatch(getRestaurantDetails(shopId))
      .unwrap()
      .then(({ data }) => {
        if (data) {
          setShopDetails(data);
          setSelectedCategory(data.categories[0]);
          // Store full list and show first page
          resetProducts(data.categories[0].products || []);
          setSignatureDishes(data?.signature_dishes || [])
        }
      })
      .catch((error: any) => {
        console.error('Error fetching restaurant details:', error);
      });
  };

  const openPreview = (item: IProduct) => {
    setSelectedItem(item);
    setSelectedTempVariant(item.variants?.[0] || null);
    translateY.setValue(SCREEN_HEIGHT * 0.72); // reset before opening
    setSheetVisible(true);
  };

  useEffect(() => {
    if (sheetVisible) {
      snapOpen();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetVisible]);

  const closePreview = () => {
    snapClose();
  };

  const handleScrollToStickyHeader = () => {
    scrollRef.current?.scrollTo({ y: heroHeightRef.current, animated: true });
  };

  const handleSearch = (text: string, products: IProduct[]) => {
    if (text.trim() === '') {
      // Reset pagination with the full category products
      resetProducts(products || []);
    } else {
      const filtered = products.filter((product: IProduct) =>
        product.name.toLowerCase().includes(text.toLowerCase()),
      );
      // Reset pagination with search results
      resetProducts(filtered || []);
    }
  };

  const handleAddToCart = (_props: {
    product_id: string;
    variant_id: string;
    shop_id: string;
    shop_name?: string;
    quantity?: number;
  }) => {
    let { product_id, variant_id, shop_id, quantity = 1, shop_name = "" } = _props;
    addProduct({
      product_id,
      variant_id,
      shop_id,
      shop_name,
      quantity,
    })
      .then(res => {
        console.log('res', res);
        if (!res?.status && res?.type === 'different_shop_error') {
          setDuplicateRestaurenProduct(_props);
        }
      })
      .catch(err => {
        console.error('Error adding product to cart:', err);
      });
  };
  const handleReplaceCartItem = () => {
    setDuplicateRestaurenProduct(null);
    addProduct({
      ...duplicateRestaurenProduct,
      isRecreateCart: true,
    });
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header
        title="Restaurant Details"
        showCartButton={true}
        containerStyle={{ paddingHorizontal: layout.screenPadding }}
      />
      {shopDetails ? (
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          stickyHeaderIndices={[1]}
          onMomentumScrollEnd={handleScrollEnd}
          onScrollEndDrag={handleScrollEnd}
          scrollEventThrottle={16}
        >
          <View
            style={styles.heroSection}
            onLayout={e => {
              heroHeightRef.current = e.nativeEvent.layout.height;
            }}
          >
            <FastImage
              source={
                shopDetails?.shop?.image
                  ? { uri: Constant.ImageURL + shopDetails.shop.image }
                  : ImagePath.noShopPlaceholder
              }
              style={styles.heroImage}
            />

            <View style={styles.heroGlowLarge} />
            <View style={styles.heroGlowSmall} />

            <LinearGradient
              colors={[
                'rgba(12, 14, 18, 0.08)',
                'rgba(12, 14, 18, 0.62)',
                'rgba(12, 14, 18, 0.92)',
              ]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.heroGradient}
            />

            <View style={styles.heroDetails}>
              {shopDetails?.shop?.have_discount ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    marginBottom: 10,
                    backgroundColor: 'rgba(255, 255, 255, 0.05)',
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 6,
                    alignSelf: 'flex-start',
                  }}
                >
                  <BadgePercent size={15} color={colors.primary} />
                  <Text style={{
                    color: colors.primary,
                    fontSize: typography.sm,
                    fontWeight: 'bold'
                  }}>
                    {shopDetails?.shop?.offer}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.heroTitle}>{shopDetails?.shop?.name}</Text>

              <View style={styles.metaRow}>
                <View style={styles.ratingRow}>
                  <Star
                    size={14}
                    color={colors.primary}
                    fill={colors.primary}
                    strokeWidth={1.9}
                  />
                  <Text style={styles.metaStrong}>
                    {shopDetails?.shop?.rating || '0.0'}
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                {shopDetails?.shop?.delivery_time ? (
                  <View style={styles.timeRow}>
                    <Clock3
                      size={15}
                      color={colors.textMuted}
                      strokeWidth={2.1}
                    />
                    <Text style={styles.metaStrong}>
                      {shopDetails?.shop?.delivery_time}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.stickySection}>
            <View style={styles.stickyCard}>
              <BlurView
                style={styles.bottomNavBlur}
                blurType="dark"
                blurAmount={15}
                blurRadius={10}
                downsampleFactor={1}
                overlayColor="transparent"
                reducedTransparencyFallbackColor="rgba(0, 0, 0, 0)"
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.categoryScroll}
                contentContainerStyle={styles.categoryScrollContent}
              >
                {shopDetails?.categories && shopDetails?.categories.length > 0
                  ? shopDetails?.categories.map((category, index) => {
                    const isActive =
                      selectedCategory?.category_id === category?.category_id;

                    return (
                      <TouchableOpacity
                        key={index}
                        activeOpacity={0.9}
                        style={
                          isActive
                            ? styles.categoryPillActive
                            : styles.categoryPill
                        }
                        onPress={() => {
                          setSelectedCategory(category);
                          // Reset search text when switching category
                          setSearchText(null);
                          // Load fresh page for new category
                          resetProducts(category?.products || []);
                          handleScrollToStickyHeader();
                          socketService.logAnalytics({
                            action: 'click',
                            name: 'Category Filter',
                            from: 'RestaurantDetails Screen',
                            params: category?.name || '',
                          });
                        }}
                      >
                        <Text
                          style={
                            isActive
                              ? styles.categoryPillTextActive
                              : styles.categoryPillText
                          }
                        >
                          {category?.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                  : null}
              </ScrollView>

              <View style={styles.searchBar}>
                <Search
                  size={18}
                  color="rgba(170, 171, 176, 0.7)"
                  strokeWidth={2.1}
                />
                <TextInput
                  value={searchText}
                  onChangeText={txt => {
                    handleSearch(txt, selectedCategory?.products || []);
                    setSearchText(txt);
                  }}
                  onFocus={handleScrollToStickyHeader}
                  placeholder="Search through 200+ delicacies..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.inputText]}
                />
              </View>
            </View>
          </View>

          <View style={styles.menuSection}>

            {signatureDishes && signatureDishes.length > 0 ? (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Signature Dishes</Text>
                  <View style={styles.sectionDivider} />
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.signatureList}
                >
                  {signatureDishes.map((item, index) => {
                    const isOneItemAvailable = item.variants.some(
                      (variant: IVariant) => variant.status === 'Available',
                    );
                    const cartQty = getCartQtyCount({
                      product_id: item.product_id,
                    });
                    const hasMultipleVariants = item.variants.length > 1;

                    return (
                      <TouchableOpacity
                        key={item.product_id || index}
                        style={styles.menuCardLarge}
                        activeOpacity={0.92}
                        onPress={() => openPreview(item)}
                      >
                        <View style={styles.menuImageOrbWrap}>
                          <FastImage
                            source={
                              item?.image
                                ? { uri: Constant.ImageURL + item.image }
                                : ImagePath.noProductPlaceholder
                            }
                            style={styles.menuImageOrb}
                            resizeMode={FastImage.resizeMode.cover}
                          />
                        </View>

                        <View style={styles.menuCardLargeContent}>
                          <View style={styles.signatureTextBlock}>
                            <Text style={styles.itemTitle} numberOfLines={1}>
                              {item?.name}
                            </Text>
                            <Text
                              style={styles.itemDescription}
                              numberOfLines={2}
                            >
                              {item.description}
                            </Text>
                          </View>

                          <View style={styles.itemBottomRow}>
                            <View>
                              <Text style={styles.itemPrice}>
                                ₹{item?.variants[0]?.price}
                              </Text>
                              <View style={styles.signatureSubMeta}>
                                {item?.type === 'Veg' ? (
                                  <View style={styles.vegBadgeSmall}>
                                    <Circle
                                      size={6}
                                      color={colors.veg}
                                      fill={colors.veg}
                                    />
                                  </View>
                                ) : item?.type === 'Non-Veg' ? (
                                  <View style={styles.nonVegBadgeSmall}>
                                    <Triangle
                                      size={6}
                                      color={colors.nonVeg}
                                      fill={colors.nonVeg}
                                    />
                                  </View>
                                ) : null}
                                <Text style={styles.itemTag}>
                                  {hasMultipleVariants
                                    ? 'CUSTOMISABLE'
                                    : item?.type || 'SIGNATURE'}
                                </Text>
                              </View>
                            </View>

                            {!isOneItemAvailable ? (
                              <View style={styles.outOfStockBadge}>
                                <Text style={styles.outOfStockBadgeText}>
                                  Out of stock
                                </Text>
                              </View>
                            ) : cartQty > 0 ? (
                              <View style={styles.qtyPill}>
                                <TouchableOpacity
                                  style={styles.qtyButton}
                                  activeOpacity={0.85}
                                  onPress={() => {
                                    if (item.variants.length === 1) {
                                      removeProduct({
                                        product_id: item.product_id,
                                        variant_id:
                                          item.variants[0].variant_id,
                                        shop_id:
                                          shopDetails?.shop?.shop_id || '',
                                        quantity: 1,
                                      }).then(() => {
                                        if (
                                          getCartQtyCount({
                                            product_id: item.product_id,
                                          }) <= 1
                                        ) {
                                          socketService.logAnalytics({
                                            action: 'click',
                                            name: 'Remove from Cart',
                                            from: 'RestaurantDetails Screen',
                                            params: `${item?.name} [${item.variants[0]?.name}]`,
                                          });
                                        }
                                      });
                                    } else {
                                      openPreview(item);
                                    }
                                  }}
                                >
                                  <Minus
                                    size={14}
                                    color={colors.primary}
                                    strokeWidth={2.6}
                                  />
                                </TouchableOpacity>
                                <Text style={styles.qtyText}>{cartQty}</Text>
                                <TouchableOpacity
                                  style={styles.qtyButton}
                                  activeOpacity={0.85}
                                  onPress={() => {
                                    if (item.variants.length === 1) {
                                      handleAddToCart({
                                        product_id: item.product_id,
                                        variant_id:
                                          item.variants[0].variant_id,
                                        shop_id:
                                          shopDetails?.shop?.shop_id || '',
                                        shop_name:
                                          shopDetails?.shop?.name || '',
                                        quantity: 1,
                                      });
                                    } else {
                                      openPreview(item);
                                    }
                                  }}
                                >
                                  <Plus
                                    size={14}
                                    color={colors.primary}
                                    strokeWidth={2.6}
                                  />
                                </TouchableOpacity>
                              </View>
                            ) : (
                              <TouchableOpacity
                                style={styles.addButtonLarge}
                                activeOpacity={0.9}
                                onPress={() => {
                                  if (item.variants.length === 1) {
                                    handleAddToCart({
                                      product_id: item.product_id,
                                      variant_id: item.variants[0].variant_id,
                                      shop_id: shopDetails?.shop?.shop_id || '',
                                      shop_name: shopDetails?.shop?.name || '',
                                      quantity: 1,
                                    });
                                    socketService.logAnalytics({
                                      action: 'click',
                                      name: 'Add to Cart',
                                      from: 'RestaurantDetails Screen',
                                      params: `${item?.name} [${item.variants[0].name}]`,
                                    });
                                  } else {
                                    openPreview(item);
                                  }
                                }}
                              >
                                <Plus
                                  size={18}
                                  color={colors.primary}
                                  strokeWidth={2.4}
                                />
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}
            <View style={styles.sectionHeaderAlt}>
              <Text style={styles.sectionTitle}>Sommelier Selection</Text>
              <View style={styles.sectionDividerAlt} />
            </View>

            <View style={styles.sommelierList}>
              {filteredProducts && filteredProducts.length > 0 ? (
                filteredProducts.map((item, ind) => {
                  const isOneItemAvailable = item.variants.some(
                    (variant: IVariant) => variant.status === 'Available',
                  );
                  return (
                    <TouchableOpacity
                      key={ind}
                      style={styles.menuCardSmall}
                      activeOpacity={0.92}
                      onPress={() => openPreview(item)}
                    >
                      <View style={styles.menuCardSmallContent}>
                        <View>
                          <FastImage
                            source={
                              item?.image
                                ? { uri: Constant.ImageURL + item.image }
                                : ImagePath.noProductPlaceholder
                            }
                            style={styles.menuImageSmall}
                          />
                          <View
                            style={{
                              position: 'absolute',
                              top: 6,
                              left: 6,
                            }}
                          >
                            {item?.type === 'Veg' ? (
                              <View
                                style={{
                                  height: 20,
                                  width: 20,
                                  justifyContent: 'center',
                                  alignItems: 'center',
                                  borderRadius: 4,
                                  borderWidth: 2,
                                  borderColor: colors.veg,
                                }}
                              >
                                <Circle
                                  size={10}
                                  color={colors.veg}
                                  fill={colors.veg}
                                />
                              </View>
                            ) : item?.type === 'Non-Veg' ? (
                              <View
                                style={{
                                  height: 20,
                                  width: 20,
                                  justifyContent: 'center',
                                  alignItems: 'center',
                                  borderRadius: 4,
                                  borderWidth: 2,
                                  borderColor: colors.nonVeg,
                                }}
                              >
                                <Triangle
                                  size={10}
                                  color={colors.nonVeg}
                                  fill={colors.nonVeg}
                                />
                              </View>
                            ) : null}
                          </View>
                        </View>

                        <View style={styles.smallTextArea}>
                          <View style={styles.smallTitleRow}>
                            <Text style={styles.smallTitle} numberOfLines={2}>
                              {item?.name}
                            </Text>
                            <Text style={styles.smallPrice}>
                              ₹{item.variants[0]?.price}
                            </Text>
                          </View>
                          <Text
                            style={styles.smallDescription}
                            numberOfLines={2}
                          >
                            {item?.description}
                          </Text>
                          <View style={styles.smallBottomRow}>
                            {/* <Text style={styles.smallTag}>{item.tag}</Text> */}
                            <View />
                            {!isOneItemAvailable ? (
                              <View style={styles.outOfStockBadge}>
                                <Text style={styles.outOfStockBadgeText}>
                                  Out of stock
                                </Text>
                              </View>
                            ) : getCartQtyCount({
                              product_id: item.product_id,
                            }) > 0 ? (
                              <View style={styles.qtyPillSmall}>
                                <TouchableOpacity
                                  style={styles.qtyButtonSmall}
                                  activeOpacity={0.85}
                                  onPress={() => {
                                    if (item.variants.length === 1) {
                                      removeProduct({
                                        product_id: item.product_id,
                                        variant_id: item.variants[0].variant_id,
                                        shop_id:
                                          shopDetails?.shop?.shop_id || '',
                                        quantity: 1,
                                      }).then(() => {
                                        if (
                                          getCartQtyCount({
                                            product_id: item.product_id,
                                          }) <= 1
                                        ) {
                                          socketService.logAnalytics({
                                            action: 'click',
                                            name: 'Remove from Cart',
                                            from: 'RestaurantDetails Screen',
                                            params: `${item?.name} [${item.variants[0]?.name}]`,
                                          });
                                        }
                                      });
                                    } else {
                                      openPreview(item);
                                    }
                                  }}
                                >
                                  <Minus
                                    size={12}
                                    color={colors.primary}
                                    strokeWidth={2.6}
                                  />
                                </TouchableOpacity>
                                <Text style={styles.qtyTextSmall}>
                                  {getCartQtyCount({
                                    product_id: item.product_id,
                                  })}
                                </Text>
                                <TouchableOpacity
                                  style={styles.qtyButtonSmall}
                                  activeOpacity={0.85}
                                  onPress={() => {
                                    if (item.variants.length === 1) {
                                      handleAddToCart({
                                        product_id: item.product_id,
                                        variant_id: item.variants[0].variant_id,
                                        shop_id:
                                          shopDetails?.shop?.shop_id || '',
                                        shop_name: shopDetails?.shop?.name || '',
                                        quantity: 1,
                                      });
                                    } else {
                                      openPreview(item);
                                    }
                                  }}
                                >
                                  <Plus
                                    size={12}
                                    color={colors.primary}
                                    strokeWidth={2.6}
                                  />
                                </TouchableOpacity>
                              </View>
                            ) : (
                              <TouchableOpacity
                                style={styles.addButtonSmall}
                                activeOpacity={0.9}
                                onPress={() => {
                                  if (item.variants.length === 1) {
                                    handleAddToCart({
                                      product_id: item.product_id,
                                      variant_id: item.variants[0].variant_id,
                                      shop_id: shopDetails?.shop?.shop_id || '',
                                      shop_name: shopDetails?.shop?.name || '',
                                      quantity: 1,
                                    });
                                    socketService.logAnalytics({
                                      action: 'click',
                                      name: 'Add to Cart',
                                      from: 'RestaurantDetails Screen',
                                      params: `${item?.name} [${item.variants[0].name}]`,
                                    });
                                  } else {
                                    openPreview(item);
                                  }
                                }}
                              >
                                <Plus
                                  size={12}
                                  color={colors.background}
                                  strokeWidth={3}
                                />
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={{ padding: 24, alignItems: 'center' }}>
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: typography.body,
                    }}
                  >
                    {searchText
                      ? `No products found matching "${searchText}"`
                      : 'No products found!'}
                  </Text>
                </View>
              )}
              {/* Loading-more spinner */}
              {isLoadingMore && (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              )}

              {/* All-loaded label */}
              {!isLoadingMore &&
                allProducts.length > 0 &&
                displayedProducts.length >= allProducts.length &&
                allProducts.length > PAGE_SIZE && (
                  <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      All {allProducts.length} items loaded
                    </Text>
                  </View>
                )}

              {displayedProducts.length < 3 && (
                <View
                  style={{
                    height:
                      SCREEN_HEIGHT * 0.15 * (3 - displayedProducts.length),
                  }}
                />
              )}
            </View>

            {/* FSSAI License & Expiry Info Card */}
            {shopDetails?.shop?.fssai_no && (
              <View style={styles.fssaiContainer}>
                <View style={styles.fssaiCard}>
                  <View style={styles.fssaiTopRow}>
                    <View style={styles.fssaiLogoBadge}>
                      <Image
                        source={ImagePath.fssaiLogo}
                        style={styles.fssaiLogoImage}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={styles.fssaiDetailsCol}>
                      <View style={styles.fssaiRow}>
                        <Text style={styles.fssaiLabel}>License No.</Text>
                        <Text style={styles.fssaiValue}>
                          {shopDetails?.shop?.fssai_no}
                        </Text>
                      </View>
                      <View style={styles.fssaiRow}>
                        <Text style={styles.fssaiLabel}>Expiry Date</Text>
                        <View style={styles.fssaiExpiryWrap}>
                          <ShieldCheck size={13} color="#10B981" strokeWidth={2.4} />
                          <Text style={styles.fssaiExpiryText}>
                            {shopDetails?.shop?.fssai_expiry}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      ) : (
        <Loader />
      )}
      <PopupMessage
        title={'Replace cart items?'}
        description={
          'Your cart contains items from another restaurant. Do you want to replace them with items from this restaurant?'
        }
        isVisible={duplicateRestaurenProduct?.product_id ? true : false}
        onBtn1Press={() => setDuplicateRestaurenProduct(null)}
        onBtn2Press={handleReplaceCartItem}
        btn2Name="Replace"
      />

      {/* ── Custom bottom sheet modal ── */}
      <Modal
        visible={sheetVisible}
        transparent
        animationType="none"
        onRequestClose={closePreview}
        statusBarTranslucent
      >
        {/* Backdrop */}
        <TouchableWithoutFeedback onPress={closePreview}>
          <View style={styles.sheetBackdrop} />
        </TouchableWithoutFeedback>

        {/* Sheet panel */}
        <Animated.View
          style={[
            styles.sheetPanel,
            {
              height:
                selectedItem?.variants && selectedItem.variants.length > 1
                  ? SCREEN_HEIGHT * 0.72
                  : SCREEN_HEIGHT * 0.5,
              transform: [{ translateY }],
            },
          ]}
        >
          {/* Blur background */}
          <BlurView
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            blurType="dark"
            blurAmount={24}
            reducedTransparencyFallbackColor="rgba(18, 20, 24, 0.95)"
          />

          {/* Drag handle */}
          <View style={styles.sheetHandleWrap} {...sheetPan.panHandlers}>
            <View style={styles.sheetHandle} />
          </View>

          {/* Content */}
          <View style={styles.sheetContent}>
            {selectedItem ? (
              <>
                {/* Scrollable area: image + body (title, desc, variants) */}
                <ScrollView
                  style={styles.sheetScrollArea}
                  contentContainerStyle={styles.sheetScrollContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View style={styles.sheetImageWrap}>
                    <View>
                      <FastImage
                        source={
                          selectedItem?.image
                            ? { uri: Constant?.ImageURL + selectedItem.image }
                            : ImagePath.noProductPlaceholder
                        }
                        style={styles.sheetImage}
                      />
                      <View
                        style={{
                          position: 'absolute',
                          top: 6,
                          left: 6,
                        }}
                      >
                        {selectedItem?.type === 'Veg' ? (
                          <View
                            style={{
                              height: 20,
                              width: 20,
                              justifyContent: 'center',
                              alignItems: 'center',
                              borderRadius: 4,
                              borderWidth: 2,
                              borderColor: colors.veg,
                            }}
                          >
                            <Circle
                              size={10}
                              color={colors.veg}
                              fill={colors.veg}
                            />
                          </View>
                        ) : selectedItem?.type === 'Non-Veg' ? (
                          <View
                            style={{
                              height: 20,
                              width: 20,
                              justifyContent: 'center',
                              alignItems: 'center',
                              borderRadius: 4,
                              borderWidth: 2,
                              borderColor: colors.nonVeg,
                            }}
                          >
                            <Triangle
                              size={10}
                              color={colors.nonVeg}
                              fill={colors.nonVeg}
                            />
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <LinearGradient
                      colors={[
                        'rgba(12, 14, 18, 0.1)',
                        'rgba(12, 14, 18, 0.6)',
                      ]}
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={styles.sheetImageOverlay}
                    />
                  </View>

                  <View style={styles.sheetBody}>
                    <View style={styles.sheetTitleRow}>
                      <Text style={styles.sheetTitle}>
                        {selectedItem?.name}
                      </Text>
                      {selectedItem?.variants &&
                        selectedItem.variants.length === 1 && (
                          <Text style={styles.sheetPrice}>
                            ₹{selectedItem.variants[0].price}
                          </Text>
                        )}
                    </View>
                    <Text style={styles.sheetDescription}>
                      {selectedItem?.description}
                    </Text>

                    {selectedItem?.variants &&
                      selectedItem.variants.length > 1 && (
                        <View style={styles.variantsSection}>
                          <View style={styles.variantsList}>
                            {selectedItem.variants.map((variant, index) => {
                              const isSelected =
                                selectedTempVariant?.variant_id ===
                                variant.variant_id;

                              return (
                                <TouchableOpacity
                                  key={index}
                                  style={styles.variantItem}
                                  activeOpacity={0.7}
                                  onPress={() =>
                                    setSelectedTempVariant(variant)
                                  }
                                >
                                  <View style={styles.variantRadio}>
                                    <View
                                      style={[
                                        styles.radioOuter,
                                        isSelected && styles.radioOuterActive,
                                      ]}
                                    >
                                      {isSelected && (
                                        <View style={styles.radioInner} />
                                      )}
                                    </View>
                                  </View>

                                  <View style={styles.variantTextContent}>
                                    <Text style={styles.variantName}>
                                      {variant.name}
                                    </Text>
                                  </View>

                                  <Text style={styles.variantItemPrice}>
                                    ₹{variant.price}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      )}
                  </View>
                </ScrollView>

                {/* Actions pinned at the bottom — always visible */}
                <View
                  style={[
                    styles.sheetActions,
                    { paddingBottom: safeAreaInstance.bottom || 0 },
                  ]}
                >
                  {!selectedTempVariant ||
                    selectedTempVariant.status !== 'Available' ? (
                    <View style={styles.sheetAddButton}>
                      <View
                        style={[
                          styles.sheetAddGradient,
                          { backgroundColor: 'rgba(255, 82, 82, 0.24)' },
                        ]}
                      >
                        <Text
                          style={{
                            color: '#FF9C9C',
                            fontSize: typography.body,
                            fontWeight: '700',
                          }}
                        >
                          Out of Stock
                        </Text>
                      </View>
                    </View>
                  ) : getCartQtyCount({
                    product_id: selectedItem.product_id,
                    variant_id: selectedTempVariant?.variant_id,
                  }) > 0 ? (
                    <View style={styles.sheetQtyPill}>
                      <TouchableOpacity
                        style={styles.sheetQtyButton}
                        activeOpacity={0.85}
                        onPress={() =>
                          removeProduct({
                            product_id: selectedItem.product_id,
                            variant_id: selectedTempVariant?.variant_id || '',
                            shop_id: shopDetails?.shop?.shop_id || '',
                            quantity: 1,
                          }).then(res => {
                            console.log('clg', res);
                            if (
                              getCartQtyCount({
                                product_id: selectedItem.product_id,
                                variant_id: selectedTempVariant?.variant_id,
                              }) <= 1
                            ) {
                              socketService.logAnalytics({
                                action: 'click',
                                name: 'Remove from Cart',
                                from: 'RestaurantDetails Screen',
                                params: `${selectedItem?.name} [${selectedTempVariant?.name}]`,
                              });
                            }
                          })
                        }
                      >
                        <Minus
                          size={16}
                          color={colors.primary}
                          strokeWidth={2.6}
                        />
                      </TouchableOpacity>
                      <Text style={styles.sheetQtyText}>
                        {getCartQtyCount({
                          product_id: selectedItem.product_id,
                          variant_id: selectedTempVariant?.variant_id,
                        })}
                      </Text>
                      <TouchableOpacity
                        style={styles.sheetQtyButton}
                        activeOpacity={0.85}
                        onPress={() =>
                          handleAddToCart({
                            product_id: selectedItem.product_id,
                            variant_id: selectedTempVariant?.variant_id || '',
                            shop_id: shopDetails?.shop?.shop_id || '',
                            shop_name: shopDetails?.shop?.name || '',
                            quantity: 1,
                          })
                        }
                      >
                        <Plus
                          size={16}
                          color={colors.primary}
                          strokeWidth={2.6}
                        />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.sheetAddButton}
                      activeOpacity={0.9}
                      onPress={() => {
                        handleAddToCart({
                          product_id: selectedItem.product_id,
                          variant_id: selectedTempVariant?.variant_id || '',
                          shop_id: shopDetails?.shop?.shop_id || '',
                          shop_name: shopDetails?.shop?.name || '',
                          quantity: 1,
                        });
                        socketService.logAnalytics({
                          action: 'click',
                          name: 'Add to Cart',
                          from: 'RestaurantDetails Screen',
                          params: `${selectedItem?.name} [${selectedTempVariant?.name}]`,
                        });
                      }}
                    >
                      <View
                        style={[
                          styles.sheetAddGradient,
                          { backgroundColor: colors.primary },
                        ]}
                      >
                        <Plus
                          size={16}
                          color={colors.onPrimaryDeep}
                          strokeWidth={2.6}
                        />
                        <Text style={styles.sheetAddText}>
                          Add to cart ₹{selectedTempVariant?.price || 0}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.sheetCloseButton}
                    activeOpacity={0.9}
                    onPress={closePreview}
                  >
                    <Text style={styles.sheetCloseText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </View>
        </Animated.View>
      </Modal>
      {isCartFloatingVisible ? (
        <View
          style={[
            styles.floatingCartContainer,
            {
              bottom:
                safeAreaInstance.bottom > 0
                  ? safeAreaInstance.bottom + 8
                  : 16,
            },
          ]}
        >
          <BlurView
            style={styles.bottomNavBlur}
            blurType="dark"
            blurAmount={15}
            blurRadius={10}
            downsampleFactor={1}
            overlayColor="transparent"
            reducedTransparencyFallbackColor="rgba(0, 0, 0, 0)"
          />
          <TouchableOpacity
            style={styles.floatingCartLeftAction}
            activeOpacity={0.88}
            onPress={() => {
              navigation.replace('RestaurantDetails', {
                shopId: cartValue?.shop_id,
              });
            }}
          >
            <View style={styles.floatingCartIconWrap}>
              <ShoppingBag
                size={20}
                color={colors.primary}
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.floatingCartInfo}>
              <Text style={styles.floatingCartShopName} numberOfLines={1}>
                {cartValue?.shop_name || 'Your Cart'}
              </Text>
              <View style={styles.floatingCartSubtextRow}>
                <Text style={styles.floatingCartSubtext}>View Menu</Text>
                <ChevronRight
                  size={12}
                  color={colors.primary}
                  strokeWidth={2.6}
                />
              </View>
            </View>
          </TouchableOpacity>

          <View style={styles.floatingCartRightGroup}>
            <TouchableOpacity
              style={styles.floatingCartButton}
              activeOpacity={0.88}
              onPress={() => {
                socketService.logAnalytics({
                  action: 'page_view',
                  name: 'Cart Screen',
                  from: 'RestaurantDetails Screen',
                });
                reset('Tabs', { screen: 'Cart' });
              }}
            >
              <Text style={styles.floatingCartButtonTitle}>View Cart</Text>
              <Text style={styles.floatingCartButtonSubtitle}>
                {totalCartCount} {totalCartCount === 1 ? 'item' : 'items'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.floatingCartDismissButton}
              activeOpacity={0.7}
              onPress={() => setIsBarDismissed(true)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={14} color="#9BA1AD" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  bottomNavBlur: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    // backgroundColor: colors.overlayDarkStrong,
  },
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 128,
  },
  heroSection: {
    width: '100%',
    height: 397,
    overflow: 'hidden',
    position: 'relative',
  },
  heroImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  heroGlowLarge: {
    position: 'absolute',
    width: 384,
    height: 384,
    borderRadius: 999,
    right: -96,
    top: -96,
    backgroundColor: 'rgba(255, 173, 58, 0.1)',
  },
  heroGlowSmall: {
    position: 'absolute',
    width: 256,
    height: 256,
    borderRadius: 999,
    left: -96,
    bottom: -58,
    backgroundColor: 'rgba(252, 183, 37, 0.05)',
  },
  heroGradient: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  heroDetails: {
    position: 'absolute',
    left: 16,
    bottom: 16,
  },
  heroKicker: {
    color: colors.primary,
    fontSize: typography.caption,
    fontWeight: '600',
    lineHeight: 15,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: typography.display2xl,
    fontWeight: '800',
    lineHeight: 40,
    letterSpacing: -1.8,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 20,
    gap: 12,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaStrong: {
    color: colors.textPrimary,
    fontSize: typography.body,
    fontWeight: '500',
    lineHeight: 20,
  },
  metaMuted: {
    color: colors.textMuted,
    fontSize: typography.body,
    fontWeight: '500',
    lineHeight: 20,
  },
  metaDivider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(70, 72, 76, 0.3)',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stickySection: {
    width: '100%',
    paddingBottom: 8,
    zIndex: 10,
  },
  stickyCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(56, 56, 56, 1)',
    paddingVertical: 16,
    paddingHorizontal: 14,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  categoryScroll: {
    height: 54,
  },
  categoryScrollContent: {
    alignItems: 'center',
    gap: 12,
    paddingRight: 16,
  },
  categoryPillActive: {
    height: 38,
    borderRadius: 99,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
  },
  categoryPill: {
    height: 38,
    borderRadius: 99,
    backgroundColor: 'rgba(29, 32, 37, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
  },
  categoryPillTextActive: {
    color: colors.onPrimaryDeep,
    fontSize: typography.body,
    fontWeight: '700',
    lineHeight: 20,
  },
  categoryPillText: {
    color: colors.textMuted,
    fontSize: typography.body,
    fontWeight: '500',
    lineHeight: 20,
  },
  searchBar: {
    marginTop: 16,
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    overflow: 'hidden',
  },
  searchPlaceholder: {
    color: 'rgba(170, 171, 176, 0.5)',
    fontSize: typography.body,
    fontWeight: '400',
  },
  inputText: {
    flex: 1,
    color: colors.textSecondary,
    fontFamily: 'Plus Jakarta Sans',
    fontSize: typography.body,
    lineHeight: 18,
    fontWeight: '500',
  },
  menuSection: {
    paddingTop: 16,
  },
  sectionHeader: {
    marginHorizontal: layout.screenPadding,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: typography.xl,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.5,
  },
  sectionDivider: {
    flex: 1,
    height: 1,
    marginLeft: 24,
    backgroundColor: 'rgba(70, 72, 76, 0.3)',
  },
  sectionHeaderAlt: {
    marginHorizontal: layout.screenPadding,
    marginTop: 16,
    height: 68,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionDividerAlt: {
    flex: 1,
    height: 1,
    marginLeft: 24,
    backgroundColor: 'rgba(70, 72, 76, 0.3)',
  },
  signatureList: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: 22,
    paddingBottom: 6,
    paddingRight: layout.screenPadding + 10,
    flexDirection: 'row',
    gap: 22,
  },
  menuCardLarge: {
    width: 300,
    minHeight: 168,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    overflow: 'visible',
  },
  menuCardLargeContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    justifyContent: 'space-between',
  },
  signatureTextBlock: {
    paddingRight: 72,
  },
  vegBadgeSmall: {
    height: 14,
    width: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: colors.veg,
  },
  nonVegBadgeSmall: {
    height: 14,
    width: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: colors.nonVeg,
  },
  signatureSubMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: typography.lg,
    fontWeight: '700',
    lineHeight: 24,
  },
  itemDescription: {
    marginTop: 6,
    color: colors.textMuted,
    fontSize: typography.sm,
    fontWeight: '400',
    lineHeight: 19,
  },
  itemBottomRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemPrice: {
    color: colors.primary,
    fontSize: typography.xl,
    fontWeight: '800',
    lineHeight: 24,
  },
  itemTag: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 14,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  addButtonLarge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 173, 58, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyPill: {
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 0, 0.35)',
    backgroundColor: 'rgba(255, 176, 0, 0.14)',
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyButton: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    color: colors.primary,
    fontSize: typography.bodyPlus,
    fontWeight: '700',
  },
  menuImageOrbWrap: {
    width: 86,
    height: 86,
    borderRadius: 43,
    position: 'absolute',
    top: -15,
    right: -10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: '#161920',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    zIndex: 2,
    overflow: 'hidden',
  },
  menuImageOrb: {
    width: '100%',
    height: '100%',
  },
  sommelierList: {
    paddingHorizontal: layout.screenPadding,
    gap: 16,
  },
  menuCardSmall: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    overflow: 'hidden',
  },
  menuCardSmallContent: {
    flex: 1,
    marginHorizontal: 13,
    marginVertical: 19,
    flexDirection: 'row',
  },
  menuImageSmall: {
    width: 96,
    height: 96,
    borderRadius: 8,
  },
  smallTextArea: {
    marginLeft: 16,
    flex: 1,
  },
  smallTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    flexWrap: 'wrap',
  },
  smallTitle: {
    flex: 1,
    flexShrink: 1,
    color: colors.textPrimary,
    fontSize: typography.md,
    fontWeight: '700',
    lineHeight: 24,
  },
  smallPrice: {
    marginLeft: 'auto',
    color: colors.primary,
    fontSize: typography.md,
    fontWeight: '700',
    lineHeight: 24,
    alignSelf: 'flex-start',
    textAlign: 'right',
  },
  smallDescription: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: typography.sm,
    fontWeight: '400',
    lineHeight: 19.5,
  },
  smallBottomRow: {
    marginTop: 10,
    height: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  smallTag: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '700',
    lineHeight: 15,
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  addButtonSmall: {
    width: 30,
    height: 30,
    borderRadius: 11,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyPillSmall: {
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 0, 0.3)',
    backgroundColor: 'rgba(255, 176, 0, 0.12)',
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyButtonSmall: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyTextSmall: {
    color: colors.primary,
    fontSize: typography.smPlus,
    fontWeight: '700',
  },
  // ── Custom sheet styles ──
  sheetBackdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sheetPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.glass,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    elevation: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  sheetContent: {
    flex: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 4,
    paddingBottom: 18,
  },
  sheetScrollArea: {
    flex: 1,
  },
  sheetScrollContent: {
    gap: 16,
    paddingBottom: 8,
  },
  sheetImageWrap: {
    height: 180,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  sheetImage: {
    width: '100%',
    height: '100%',
  },
  sheetImageOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheetBody: {
    gap: 12,
    paddingTop: 4,
  },
  sheetActionsWrapper: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  sheetTitle: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: typography.xl,
    fontWeight: '700',
    lineHeight: 28,
  },
  sheetPrice: {
    color: colors.primary,
    fontSize: typography.xl,
    fontWeight: '700',
    lineHeight: 28,
  },
  sheetDescription: {
    color: colors.textMuted,
    fontSize: typography.bodyPlus,
    lineHeight: 22,
  },
  sheetMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sheetMetaPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  sheetMetaText: {
    color: colors.textPrimary,
    fontSize: typography.captionPlus,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  sheetMetaCaption: {
    color: colors.textMuted,
    fontSize: typography.captionPlus,
    fontWeight: '600',
  },
  sheetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  sheetAddButton: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    overflow: 'hidden',
  },
  sheetAddGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  sheetAddText: {
    color: colors.onPrimaryDeep,
    fontSize: typography.bodyPlus,
    fontWeight: '700',
  },
  sheetQtyPill: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 0, 0.3)',
    backgroundColor: 'rgba(255, 176, 0, 0.12)',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetQtyButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetQtyText: {
    color: colors.textPrimary,
    fontSize: typography.bodyPlus,
    fontWeight: '700',
  },
  sheetCloseButton: {
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCloseText: {
    color: colors.textPrimary,
    fontSize: typography.bodyPlus,
    fontWeight: '700',
  },
  variantsSection: {
    marginTop: 10,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  variantsLabel: {
    color: colors.textPrimary,
    fontSize: typography.lg,
    fontWeight: '700',
    lineHeight: 28,
    marginBottom: 6,
  },
  variantsSubtitle: {
    color: colors.textMuted,
    fontSize: typography.sm,
    fontWeight: '500',
    lineHeight: 19.5,
    marginBottom: 16,
  },
  variantsList: {
    gap: 12,
  },
  variantItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    gap: 12,
  },
  variantRadio: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    borderColor: colors.primary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  variantTextContent: {
    flex: 1,
  },
  variantName: {
    color: colors.textPrimary,
    fontSize: typography.body,
    fontWeight: '600',
    lineHeight: 20,
  },
  variantItemPrice: {
    color: colors.primary,
    fontSize: typography.body,
    fontWeight: '700',
    lineHeight: 20,
  },
  //
  outOfStockBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 82, 82, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 82, 82, 0.28)',
  },
  outOfStockBadgeText: {
    color: '#FF9C9C',
    fontSize: typography.captionPlus,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  floatingCartContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    zIndex: 99,
  },
  floatingCartLeftAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  floatingCartIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingCartInfo: {
    marginLeft: 10,
    flex: 1,
  },
  floatingCartShopName: {
    color: colors.textPrimary,
    fontSize: typography.bodyPlus,
    fontWeight: '700',
    lineHeight: 18,
  },
  floatingCartSubtextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  floatingCartSubtext: {
    color: colors.primary,
    fontSize: typography.captionPlus,
    fontWeight: '600',
  },
  floatingCartRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingCartButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
  },
  floatingCartButtonTitle: {
    color: colors.black,
    fontSize: typography.smPlus,
    fontWeight: '700',
    lineHeight: 16,
  },
  floatingCartButtonSubtitle: {
    color: colors.onPrimaryDark,
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 12,
    marginTop: 1,
  },
  floatingCartDismissButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fssaiContainer: {
    paddingHorizontal: layout.screenPadding,
    marginTop: 20,
    marginBottom: 16,
  },
  fssaiCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 16,
  },
  fssaiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  fssaiLogoBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fssaiLogoImage: {
    width: 60,
    height: 30,
  },
  fssaiDetailsCol: {
    flex: 1,
    gap: 4,
  },
  fssaiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fssaiLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  fssaiValue: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  fssaiExpiryWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fssaiExpiryText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
  }
});

export default RestaurantDetails;
