/* eslint-disable react-native/no-inline-styles */
import React, { useState } from 'react';
import {
  Animated,
  Image,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  CompositeNavigationProp,
  useNavigation,
} from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  Bell,
  ChevronDown,
  Circle,
  LocateFixed,
  MapPin,
  MapPinOff,
  Minus,
  Plus,
  Search,
  StarIcon,
  Triangle,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, layout, typography } from '../constants/theme';
import WeatherAlertTooltip from '../components/WeatherAlertTooltip';
import { useWeatherAlert } from '../contexts/WeatherAlertContext';
import type { RootStackParamList, RootTabParamList } from '../types/navigation';
import { navigate, reset } from '../utils/navigationRef';
import { useDispatch, useSelector } from '../redux/store';
import { getAddressList, updateFCM, updateLocation } from '../redux/user/userAction';
import { Constant } from '../constants/Constant';
import { ImagePath } from '../constants/ImagePath';
import { getPendingRatings, homePageAPI } from '../redux/app/appAction';
import { HomeEventSlide, IHomePageData } from '../types';
import { useCart } from '../hooks';
import { showToaster } from '../utils/toaster';
import { fetchUserCurrentLocation } from '../utils/helper';
import { setUserCurrentCoords } from '../redux/user/userSlice';
import Loader from '../components/Loader';
import EventSection from '../components/EventSection';
import { setIsBadWeather } from '../redux/app/appSlice';
import socketService from '../utils/socket-service';
import DeviceInfo from 'react-native-device-info';
import NetInfo from '@react-native-community/netinfo';
import messaging from '@react-native-firebase/messaging';
import LinearGradient from 'react-native-linear-gradient';

type HomeScreenNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<RootTabParamList, 'Home'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const HomeScreen = () => {
  const navigation = useNavigation<HomeScreenNavigationProp>();
  const dispatch = useDispatch();
  const { addresses } = useSelector(state => state.user);
  const { userCurrentCoords } = useSelector(state => state.user);
  const { isBadWeather, show } = useWeatherAlert();
  const { getCartQtyCount, removeProduct, addProduct } = useCart();

  const [homePageData, setHomePageData] = useState<IHomePageData | null>();
  const [isHomePageDataFetching, setIsHomePageDataFetching] =
    useState<boolean>(true);

  const [activeHeroIndex, setActiveHeroIndex] = React.useState(0);
  const heroFadeAnim = React.useRef(new Animated.Value(0)).current;
  const heroSlideAnim = React.useRef(new Animated.Value(24)).current;

  const [selectedAddressId, setSelectedAddressId] = React.useState('');
  const [isAddressSheetOpen, setIsAddressSheetOpen] = React.useState(false);
  const [isLocating, setIsLocating] = React.useState(false);
  const [currentPlace, setCurrentPlace] = React.useState<string | null>(null);
  const [isNotifiPermissionGranted, setIsNotifiPermissionGranted] = React.useState(false);

  const heroSlideCount = homePageData?.slides?.length || 0;

  const eventSlides = React.useMemo(() => homePageData?.events || [], [homePageData]);

  const currentLocationLabel = React.useMemo(() => {
    if (currentPlace) {
      return currentPlace;
    }

    return 'Choose delivery address';
  }, [currentPlace]);

  const resolvedLocationLabel = isLocating
    ? 'Locating current position...'
    : currentLocationLabel;

  React.useEffect(() => {
    _handleUpdateFCM();
    handleFetchHomePageData();
    dispatch(getPendingRatings());
    updateDeviceInfo();
    setTimeout(() => {
      requestNotificationPermission();
    }, 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestNotificationPermission = async () => {
    console.log('Requesting notification permission...');
    try {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      const isPermissionGranted = await messaging().hasPermission();
      console.log('Notification permission granted:', isPermissionGranted);
      setIsNotifiPermissionGranted(isPermissionGranted === messaging.AuthorizationStatus.AUTHORIZED);
    } catch (err) {
      console.log('requestNotificationPermission error: ', err);
    }
  };

  const handleFetchHomePageData = () => {
    dispatch(homePageAPI())
      .unwrap()
      .then(({ data }) => {
        setHomePageData(data);
        dispatch(setIsBadWeather(data?.bad_weather));
      })
      .catch(error => {
        console.log('Error fetching home page data:', error);
        setHomePageData(null);
      })
      .finally(() => {
        setIsHomePageDataFetching(false);
      });
  };

  const _handleUpdateFCM = async () => {
    const token = await messaging().getToken();
    dispatch(updateFCM({ token: token }));
  };

  const updateDeviceInfo = async () => {
    const currentVersion = DeviceInfo.getVersion();
    const uniqueId = await DeviceInfo.getUniqueId();
    const brand = DeviceInfo.getBrand();
    const deviceName = await DeviceInfo.getDeviceName();
    const systemVersion = DeviceInfo.getSystemVersion();
    const batteryLevel = await DeviceInfo.getBatteryLevel();
    const networkType = await checkNetworkType();

    socketService.emit('device_info', {
      version: currentVersion,
      device_id: uniqueId,
      brand: brand,
      device_name: deviceName,
      base_os: Platform.OS,
      system_version: systemVersion,
      battery_level: Math.round(batteryLevel * 100), // Convert to percentage
      network_type: networkType
    });
  };

  const checkNetworkType = async () => {
    const state = await NetInfo.fetch();

    if (!state.isConnected) {
      console.log("No internet connection");
      return 'none';
    }

    return state.type; // Returns 'wifi', 'cellular', 'none', etc.
  };

  React.useEffect(() => {
    if (heroSlideCount < 2) {
      return;
    }

    const intervalId = setInterval(() => {
      setActiveHeroIndex(prev => (prev + 1) % heroSlideCount);
    }, 5000);

    return () => clearInterval(intervalId);
  }, [heroSlideCount]);

  React.useEffect(() => {
    heroFadeAnim.setValue(0);
    heroSlideAnim.setValue(24);

    Animated.parallel([
      Animated.timing(heroFadeAnim, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
      Animated.timing(heroSlideAnim, {
        toValue: 0,
        duration: 450,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeHeroIndex, heroFadeAnim, heroSlideAnim]);

  React.useEffect(() => {
    if (!userCurrentCoords) {
      setCurrentPlace(null);
      return;
    }

    let isActive = true;

    const reverseGeocode = async () => {
      try {
        if (!Constant.MapKey) {
          return;
        }

        const response = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${userCurrentCoords.latitude},${userCurrentCoords.longitude}&key=${Constant.MapKey}&language=en`,
        );

        if (!response.ok) {
          return;
        }

        const data = await response.json();
        // console.log('Reverse geocoding result:', data);
        const bestResult = Array.isArray(data?.results)
          ? data.results[0]
          : null;
        const plusCodeCompound = data?.plus_code?.compound_code;
        const place = plusCodeCompound || bestResult?.formatted_address;

        if (isActive && typeof place === 'string') {
          setCurrentPlace(place);
        }
      } catch (error) {
        console.log('reverse geocoding error:', error);
        if (isActive) {
          setCurrentPlace(null);
        }
      }
    };

    reverseGeocode();

    return () => {
      isActive = false;
    };
  }, [userCurrentCoords]);

  const handleGetAddress = () => {
    dispatch(getAddressList());
  };

  const handleEventAction = React.useCallback(
    (eventItem: HomeEventSlide | any) => {
      const productId = eventItem?.item?.product_id || '';
      const variantId = eventItem?.item?.variant_id || '';
      const shopId = eventItem?.item?.shop_id || '';
      const shopName = eventItem?.item?.shop_name || '';

      socketService.logAnalytics({
        action: 'click',
        name: 'Event Button',
        from: 'Home Screen',
        params: eventItem?.redirect_to,
      });

      if (eventItem?.redirect_to == 'cart') {
        addProduct({
          product_id: productId,
          variant_id: variantId,
          shop_id: shopId,
          shop_name: shopName,
          quantity: 1,
        }).then(res => {
          if (res.type === 'different_shop_error') {
            showToaster(
              'Replaced cart items with the new product from a different restaurant.',
            );
            addProduct({
              product_id: productId,
              variant_id: variantId,
              shop_id: shopId,
              shop_name: shopName,
              quantity: 1,
              isRecreateCart: true,
            });
          }

          reset('Tabs', {
            screen: 'Cart',
          });
        });
      } else if (eventItem?.redirect_to == 'restaurant') {
        navigation.navigate('RestaurantDetails', {
          shopId: eventItem?.redirect_id,
        });
      } else if (eventItem?.redirect_to == 'profile') {
        navigation.navigate('PersonalInfo');
      } else if (eventItem?.redirect_to == 'restaurants') {
        reset('Tabs', {
          screen: 'Restaurants',
          params: { category_id: eventItem?.redirect_id || null },
        });
      } else if (eventItem?.redirect_to === 'url') {
        Linking.openURL(eventItem?.redirect_id)
      }
    },
    [addProduct, navigation],
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <WeatherAlertTooltip />
      <View style={styles.header}>
        <View style={styles.userInfo}>
          <View style={styles.avatarContainer}>
            <View style={styles.logoBadge}>
              <Image source={ImagePath.logo} style={styles.avatar} />
            </View>
          </View>
          <View style={styles.userTextContent}>
            <Text style={styles.welcomeText} numberOfLines={1}>
              Ahaari
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.locationSelector}
              onPress={() => {
                setIsAddressSheetOpen(true);
                handleGetAddress();
              }}
            >
              <MapPin size={12} color={colors.primary} />
              <Text style={styles.locationText} numberOfLines={1}>
                {resolvedLocationLabel}
              </Text>
              <ChevronDown size={14} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.headerRightSize}
            onPress={() => {
              socketService.logAnalytics({
                action: 'page_view',
                name: 'Search Screen',
                from: 'Home Screen',
              });
              navigation.navigate('Search');
            }}
          >
            <Search size={20} color="#FFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerRightSize}
            onPress={() => {
              if (isBadWeather) {
                show();
              } else {
                requestNotificationPermission();
              }
            }}
            accessibilityLabel="Weather warning"
          >
            {isBadWeather ? (
              <AlertTriangle size={20} color={colors.accentCoral} />
            ) : (
              <>
                <Bell size={20} color="#FFF" />
                {isNotifiPermissionGranted ?
                  null
                  :
                  <View
                    style={{
                      position: 'absolute',
                      top: 10,
                      right: 10,
                      width: 8,
                      height: 8,
                      backgroundColor: colors.primary,
                      borderRadius: 4,
                    }}
                  />
                }
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {homePageData ? (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {eventSlides.length > 0 ? (
            <EventSection eventSlides={eventSlides} onAction={handleEventAction} />
          ) : (
            <View style={styles.heroCard}>
              <View style={styles.heroImageContainer}>
                {homePageData?.slides &&
                  homePageData?.slides[activeHeroIndex] ? (
                  <Animated.View
                    style={[
                      styles.heroImageMotion,
                      {
                        opacity: heroFadeAnim,
                        transform: [{ translateX: heroSlideAnim }],
                      },
                    ]}
                  >
                    <Image
                      source={{
                        uri:
                          Constant.ImageURL +
                          homePageData?.slides[activeHeroIndex].image,
                      }}
                      style={styles.heroImage}
                    />
                  </Animated.View>
                ) : null}
                <View style={styles.heroDots}>
                  {homePageData?.slides.map((slide, index) => (
                    <View
                      key={slide.id}
                      style={[
                        styles.heroDot,
                        index === activeHeroIndex ? styles.heroDotActive : null,
                      ]}
                    />
                  ))}
                </View>
              </View>
            </View>
          )}

          {/* ── Category List ──────────────────────────────────── */}
          {homePageData?.categories && homePageData?.categories.length > 0 ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Categories</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.horizontalScroll}
                contentContainerStyle={styles.categoryScrollContent}
              >
                {homePageData?.categories.map((cat, index) => {
                  return (
                    <TouchableOpacity
                      key={index}
                      activeOpacity={0.8}
                      style={styles.categoryItem}
                      onPress={() => {
                        socketService.logAnalytics({
                          action: 'page_view',
                          name: 'Restaurants Screen',
                          from: 'Home Screen',
                          params: cat?.name || '',
                        });
                        reset('Tabs', {
                          screen: 'Restaurants',
                          params: { category_id: cat?.category_id || null },
                        });
                      }}
                    >
                      <View style={[styles.categoryIconContainer]}>
                        {cat?.emoji ? (
                          <Text style={styles.categoryEmoji}>{cat?.emoji}</Text>
                        ) : (
                          <Image
                            source={{
                              uri: Constant.ImageURL + cat?.image,
                            }}
                            style={styles.categoryIcon}
                          />
                        )}
                      </View>
                      <Text style={[styles.categoryLabel]} numberOfLines={1}>
                        {cat?.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          {homePageData?.todaySpecials &&
            homePageData?.todaySpecials.length > 0 ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Today's Specials</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.horizontalScroll}
                contentContainerStyle={styles.horizontalScrollContent}
              >
                {homePageData?.todaySpecials.map((item, index) => (
                  <View key={index} style={styles.specialCard}>
                    <View style={styles.specialImageContainer}>
                      <Image
                        source={
                          item?.image
                            ? { uri: Constant.ImageURL + item.image }
                            : ImagePath.noProductPlaceholder
                        }
                        style={styles.specialImage}
                      />
                      <View style={styles.priceBadge}>
                        <Text style={styles.priceText}>₹{item?.price}</Text>
                      </View>
                      <View
                        style={{
                          position: 'absolute',
                          top: 16,
                          left: 16,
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
                    <View style={styles.specialContent}>
                      <View style={styles.smallBottomRow}>
                        <View
                          style={{
                            maxWidth: '70%',
                          }}
                        >
                          <Text style={styles.specialTitle} numberOfLines={2}>
                            {item?.name}
                          </Text>
                        </View>
                        {getCartQtyCount({ variant_id: item.variant_id }) >
                          0 ? (
                          <View style={styles.qtyPillSmall}>
                            <TouchableOpacity
                              style={styles.qtyButtonSmall}
                              activeOpacity={0.85}
                              onPress={() => {
                                removeProduct({
                                  product_id: item?.product_id,
                                  variant_id: item?.variant_id,
                                  shop_id: item?.shop_id || '',
                                  quantity: 1,
                                }).then(res => {
                                  console.log('res', res);
                                  if (
                                    getCartQtyCount({
                                      product_id: item.product_id,
                                    }) <= 1
                                  ) {
                                    socketService.logAnalytics({
                                      action: 'click',
                                      name: 'Remove from Cart',
                                      from: 'Home Screen',
                                      params: item?.name,
                                    });
                                  }
                                });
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
                                addProduct({
                                  product_id: item.product_id,
                                  variant_id: item?.variant_id,
                                  shop_id: item?.shop_id || '',
                                  shop_name: item?.shop_name || '',
                                  quantity: 1,
                                });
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
                            style={[styles.addButtonSmall, { opacity: item?.status !== 'Available' ? 0.7 : 1 }]}
                            activeOpacity={0.9}
                            onPress={() => {
                              addProduct({
                                product_id: item.product_id,
                                variant_id: item?.variant_id,
                                shop_id: item?.shop_id || '',
                                shop_name: item?.shop_name || '',
                                quantity: 1,
                              }).then(res => {
                                if (res.type === 'different_shop_error') {
                                  showToaster(
                                    'Replaced cart items with the new product from a different restaurant.',
                                  );
                                  addProduct({
                                    product_id: item.product_id,
                                    variant_id: item?.variant_id,
                                    shop_id: item?.shop_id || '',
                                    shop_name: item?.shop_name || '',
                                    quantity: 1,
                                    isRecreateCart: true,
                                  });
                                }
                                socketService.logAnalytics({
                                  action: 'click',
                                  name: 'Add to Cart',
                                  from: 'Home Screen',
                                  params: item?.name,
                                });
                              });
                            }}
                            disabled={item?.status !== 'Available'}
                          >
                            <Plus
                              size={12}
                              color={colors.background}
                              strokeWidth={3}
                            />
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.shopName} numberOfLines={2}>
                        By {item?.shop_name}
                      </Text>
                      <Text style={styles.descText} numberOfLines={2}>
                        {item?.description}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}

          {homePageData?.coupons && homePageData?.coupons.length > 0 ? (
            <>
              {/* --- EXCLUSIVE OFFERS --- */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Exclusive Offers</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.horizontalScroll}
                contentContainerStyle={styles.horizontalScrollContent}
              >
                {homePageData?.coupons.map((coupon, index) => (
                  <View style={styles.offerCard} key={index}>
                    {/* <View style={styles.offerGlowBlob} /> */}
                    <Text style={styles.offerTag}>{coupon?.expire_on}</Text>
                    <Text style={styles.offerTitle} numberOfLines={1}>
                      {coupon?.title}
                    </Text>
                    <Text style={styles.offerDesc}>{coupon?.description}</Text>
                    <TouchableOpacity
                      style={styles.offerAction}
                      activeOpacity={0.9}
                      onPress={() => {
                        navigate('Cart');
                      }}
                    >
                      <Text style={styles.offerActionText}>Claim Now</Text>
                      <ArrowRight size={14} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}

          {/* ── New Arrivals ─────────────────────────────────── */}
          {homePageData?.new_arrivals && homePageData?.new_arrivals.length > 0 ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>New Arrivals</Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.horizontalScroll}
                contentContainerStyle={styles.newArrivalScrollContent}
              >
                {homePageData?.new_arrivals.map((item, index) => (
                  <View style={styles.newArrivalCard} key={index}>
                    <View style={styles.newArrivalImageWrap}>
                      <Image
                        source={
                          item?.image
                            ? { uri: Constant.ImageURL + item.image }
                            : ImagePath.noProductPlaceholder
                        }
                        style={styles.newArrivalImage}
                      />
                      {item?.type === "Veg" ? (
                        <View style={styles.newArrivalDietBadge}>
                          <View style={styles.vegIndicator}>
                            <Circle size={7} color={colors.veg} fill={colors.veg} />
                          </View>
                        </View>
                      ) : (
                        <View style={styles.newArrivalDietBadge}>
                          <View style={styles.vegIndicator}>
                            <Circle size={7} color={colors.veg} fill={colors.veg} />
                          </View>
                        </View>
                      )}
                      <View style={styles.newBadgePill}>
                        <Text style={styles.newBadgePillText}>NEW</Text>
                      </View>
                    </View>
                    <View style={styles.newArrivalInfo}>
                      <Text style={styles.newArrivalName} numberOfLines={1}>
                        {item?.name}
                      </Text>
                      <Text style={styles.newArrivalShop} numberOfLines={1}>
                        {item?.shop_name}
                      </Text>
                      <View style={styles.newArrivalFooter}>
                        <Text style={styles.newArrivalPrice}>₹{item?.price}</Text>
                        {/* <TouchableOpacity style={styles.newArrivalAddBtn} activeOpacity={0.85}>
                          <Plus size={13} color={colors.background} strokeWidth={3} />
                        </TouchableOpacity> */}
                        {getCartQtyCount({ variant_id: item.variant_id }) >
                          0 ? (
                          <View style={styles.qtyPillSmall}>
                            <TouchableOpacity
                              style={styles.qtyButtonSmall}
                              activeOpacity={0.85}
                              onPress={() => {
                                removeProduct({
                                  product_id: item?.product_id,
                                  variant_id: item?.variant_id,
                                  shop_id: item?.shop_id || '',
                                  quantity: 1,
                                }).then(res => {
                                  console.log('res', res);
                                  if (
                                    getCartQtyCount({
                                      product_id: item.product_id,
                                    }) <= 1
                                  ) {
                                    socketService.logAnalytics({
                                      action: 'click',
                                      name: 'Remove from Cart',
                                      from: 'Home Screen',
                                      params: item?.name,
                                    });
                                  }
                                });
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
                                addProduct({
                                  product_id: item.product_id,
                                  variant_id: item?.variant_id,
                                  shop_id: item?.shop_id || '',
                                  shop_name: item?.shop_name || '',
                                  quantity: 1,
                                });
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
                            style={[styles.newArrivalAddBtn, { opacity: item?.status !== 'Available' ? 0.7 : 1 }]}
                            activeOpacity={0.9}
                            onPress={() => {
                              addProduct({
                                product_id: item.product_id,
                                variant_id: item?.variant_id,
                                shop_id: item?.shop_id || '',
                                shop_name: item?.shop_name || '',
                                quantity: 1,
                              }).then(res => {
                                console.log('ress', res);
                                if (res.type === 'different_shop_error') {
                                  showToaster(
                                    'Replaced cart items with the new product from a different restaurant.',
                                  );
                                  addProduct({
                                    product_id: item.product_id,
                                    variant_id: item?.variant_id,
                                    shop_id: item?.shop_id || '',
                                    shop_name: item?.shop_name || '',
                                    quantity: 1,
                                    isRecreateCart: true,
                                  });
                                }
                                socketService.logAnalytics({
                                  action: 'click',
                                  name: 'Add to Cart',
                                  from: 'Home Screen',
                                  params: item?.name,
                                });
                              });
                            }}
                            disabled={item?.status !== 'Available'}
                          >
                            <Plus
                              size={12}
                              color={colors.background}
                              strokeWidth={3.5}
                            /><Text style={styles.addButtonSmallText}>
                              ADD
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}

          {homePageData?.shops && homePageData?.shops.length > 0 ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Featured Restaurants</Text>
              </View>
              <View style={styles.restaurantList}>
                {homePageData?.shops.map((restaurant, index) => (
                  <TouchableOpacity
                    key={index}
                    style={styles.restaurantCard}
                    onPress={() => {
                      socketService.logAnalytics({
                        action: 'page_view',
                        name: 'RestaurantDetails Screen',
                        from: 'Home Screen',
                        params: restaurant?.name || '',
                      });
                      navigation.navigate('RestaurantDetails', {
                        shopId: restaurant?.shop_id,
                      });
                    }}
                  >
                    <Image
                      source={
                        restaurant?.image
                          ? { uri: Constant.ImageURL + restaurant?.image }
                          : ImagePath.noShopPlaceholder
                      }
                      style={styles.restaurantImage}
                    />
                    <View style={styles.restaurantInfo}>
                      <View style={styles.restaurantHeader}>
                        <View
                          style={{
                            flex: 1,
                          }}
                        >
                          <Text style={styles.restaurantName}>
                            {restaurant?.name}
                          </Text>
                        </View>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                            paddingHorizontal: 6,
                            paddingVertical: 4,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: 'rgba(255, 255, 255, 0.1)',
                          }}
                        >
                          <StarIcon
                            size={12}
                            color={colors.primary}
                            fill={colors.primary}
                          />
                          <Text style={styles.badgeText}>
                            {restaurant?.rating || '0.0'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.restaurantDetails}>
                        {restaurant?.type} - {restaurant?.time}
                      </Text>
                      {restaurant?.have_discount ? (
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            marginTop: 5,
                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                            paddingHorizontal: 8,
                            paddingVertical: 5,
                            borderRadius: 6,
                            alignSelf: 'flex-start',
                          }}
                        >
                          <BadgePercent size={15} color={colors.primary} />
                          <Text style={styles.badgeText}>
                            {restaurant?.offer}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          {/* <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Chef's Recommendation</Text>
          </View>

          <View style={styles.chefsPickCard}>
            <View style={styles.chefsPickImageWrap}>
              <Image
                source={ImagePath.noProductPlaceholder}
                style={styles.chefsPickImage}
              />
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.55)']}
                start={{ x: 0.5, y: 0.3 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </View>
            <View style={styles.chefsPickContent}>
              <View style={styles.chefsPickMetaRow}>
                <View style={styles.chefsChoiceBadge}>
                  <Text style={styles.chefsChoiceBadgeText}>CHEF'S CHOICE</Text>
                  <Text style={styles.chefsChoiceSep}>  •  </Text>
                  <Text style={styles.chefsChoiceRestaurant} numberOfLines={1}>
                    The Baking Company
                  </Text>
                </View>
                <View style={styles.chefsPickRatingPill}>
                  <StarIcon size={11} color={colors.primary} fill={colors.primary} />
                  <Text style={styles.chefsPickRatingText}>
                    4.8
                  </Text>
                </View>
              </View>
              <Text style={styles.chefsPickName}>Dish Name</Text>
              <Text style={styles.chefsPickDesc} numberOfLines={2}>
                Indulge in our chef's special - a heavenly chocolate lava cake with a gooey center, topped with a scoop of vanilla ice cream. A perfect blend of rich chocolate and creamy sweetness that will melt your heart.
              </Text>
              <View style={styles.chefsPickFooter}>
                <Text style={styles.chefsPickPrice}>
                  ₹1000
                </Text>
                <TouchableOpacity
                  style={styles.chefsPickOrderBtn}
                  activeOpacity={0.88}

                >
                  <Text style={styles.chefsPickOrderBtnText}>Order Now</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View> */}
        </ScrollView>
      ) : isHomePageDataFetching ? (
        <Loader />
      ) : (
        <View style={styles.comingSoonSection}>
          <View style={styles.comingSoonIconContainer}>
            <MapPinOff size={48} color={colors.primary} strokeWidth={1.5} />
          </View>
          <Text style={styles.comingSoonTitle}>
            We're not in your neighborhood
          </Text>
          <Text style={styles.comingSoonSubTitle}>just yet.</Text>

          <Text style={styles.comingSoonSubtitle}>
            We haven&apos;t reached this area yet. Our team is working hard to
            expand coverage to your neighborhood soon.
          </Text>
          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.comingSoonButton}
            onPress={() => {
              setIsAddressSheetOpen(true);
              handleGetAddress();
            }}
          >
            <Text style={styles.comingSoonButtonText}>Change Location</Text>
          </TouchableOpacity>
          {currentPlace && (
            <Text style={styles.comingSoonPlaceText} numberOfLines={1}>
              {currentPlace}
            </Text>
          )}
        </View>
      )}

      <Modal
        transparent
        animationType="slide"
        visible={isAddressSheetOpen}
        onRequestClose={() => setIsAddressSheetOpen(false)}
      >
        <View style={styles.sheetWrapper}>
          <Pressable
            style={styles.sheetBackdrop}
            onPress={() => setIsAddressSheetOpen(false)}
          />
          <View style={styles.sheetContainer}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Choose delivery address</Text>

            <TouchableOpacity
              activeOpacity={0.9}
              style={styles.useLocationCard}
              onPress={() => {
                setIsAddressSheetOpen(false);
                setIsLocating(true);
                fetchUserCurrentLocation()
                  .then((coords: any) => {
                    console.log('coords fetch success', coords);
                    if (coords && coords?.latitude && coords?.longitude) {
                      dispatch(setUserCurrentCoords(coords));
                      dispatch(
                        updateLocation({
                          latitude: coords.latitude,
                          longitude: coords.longitude,
                        }),
                      )
                        .unwrap()
                        .then(() => {
                          handleFetchHomePageData();
                        });
                      setSelectedAddressId('');
                    }
                  })
                  .finally(() => {
                    setIsLocating(false);
                  });
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <LocateFixed color={colors.primary} />

                <View style={{ marginLeft: 12 }}>
                  <Text style={styles.useLocationTitle}>
                    Use current location
                  </Text>
                  <Text style={styles.useLocationSub}>
                    Detect your current address
                  </Text>
                </View>
              </View>
            </TouchableOpacity>

            <View style={styles.sheetList}>
              {addresses && addresses.length > 0 ? (
                addresses.map(option => {
                  const isSelected = option?.address_id === selectedAddressId;

                  return (
                    <TouchableOpacity
                      key={option?.address_id}
                      activeOpacity={0.9}
                      style={[
                        styles.addressOption,
                        isSelected ? styles.addressOptionActive : null,
                      ]}
                      onPress={() => {
                        setSelectedAddressId(option?.address_id);
                        setIsAddressSheetOpen(false);
                        setCurrentPlace(option?.address);
                        dispatch(
                          updateLocation({
                            address_id: option?.address_id,
                          }),
                        )
                          .unwrap()
                          .then(() => {
                            handleFetchHomePageData();
                          });
                      }}
                    >
                      <View style={styles.addressOptionHeader}>
                        <Text style={styles.addressTag}>{option?.type}</Text>
                        {isSelected ? (
                          <View style={styles.addressSelectedBadge}>
                            <Text style={styles.addressSelectedBadgeText}>
                              Selected
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.addressLine}>{option?.address}</Text>
                      <Text style={styles.addressLine}>
                        {(option?.landmark ? option?.landmark + ',' : '') +
                          ' ' +
                          option?.pincode}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <Text
                  style={{
                    color: colors.textTertiary,
                    fontSize: typography.body,
                    fontWeight: '500',
                    textAlign: 'center',
                    marginTop: 10,
                    marginBottom: 24,
                  }}
                >
                  No saved addresses found. Please add a new address to get
                  started.
                </Text>
              )}
            </View>
            <TouchableOpacity
              style={styles.manageAddressButton}
              activeOpacity={0.9}
              onPress={() => {
                setIsAddressSheetOpen(false);
                navigate('AddAddress');
              }}
            >
              <Text style={styles.manageAddressText}>+ Add new addresses</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default HomeScreen;



const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 120,
    paddingTop: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: 12,
    minHeight: 70,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 1,
  },
  avatarContainer: {
    position: 'relative',
  },
  logoBadge: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatar: {
    width: 38,
    height: 38,
    resizeMode: 'contain',
  },
  userTextContent: {
    gap: 2,
  },
  welcomeText: {
    color: colors.textPrimary,
    fontSize: typography.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  locationSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    color: colors.textMuted,
    fontSize: typography.sm,
    maxWidth: '70%',
  },
  headerRight: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  headerRightSize: {
    width: 44,
    height: 44,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  heroCard: {
    marginHorizontal: layout.screenPadding,
    backgroundColor: colors.glass,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  heroImageContainer: {
    width: '100%',
    aspectRatio: 16 / 10,
    position: 'relative',
    overflow: 'hidden',
  },
  heroImageMotion: {
    width: '100%',
    height: '100%',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  heroDots: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  heroDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  heroDotActive: {
    width: 20,
    backgroundColor: colors.primary,
    borderColor: 'rgba(255, 176, 0, 0.5)',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    marginTop: 32,
    marginBottom: 16,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: typography.xl,
    fontWeight: 'bold',
  },
  horizontalScroll: {
    paddingLeft: 24,
  },
  horizontalScrollContent: {
    paddingRight: 48,
    gap: 20,
  },
  // ── Categories ───────────────────────────────────────────────────────────
  categoryScrollContent: {
    paddingRight: 48,
    gap: 16,
  },
  categoryItem: {
    alignItems: 'center',
    width: 72,
  },
  categoryIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  categoryIconContainerActive: {
    // backgroundColor: 'rgba(255, 176, 0, 0.12)',
    borderColor: 'rgba(255, 176, 0, 0.4)',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    // boxShadow: `0px 0px 10px rgba(255, 176, 0, 0.3)`,
  },
  categoryEmoji: {
    fontSize: 28,
  },
  categoryIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    resizeMode: 'contain',
  },
  categoryLabel: {
    color: colors.textMuted,
    fontSize: typography.sm,
    fontWeight: '600',
    textAlign: 'center',
  },
  categoryLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  specialCard: {
    width: 300,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
  },
  specialImageContainer: {
    backgroundColor: colors.glass,
    // padding: 8,
    // borderRadius: 24,
    aspectRatio: 4 / 3,
    overflow: 'hidden',
  },
  specialImage: {
    width: '100%',
    height: '100%',
  },
  specialContent: {
    padding: 15,
    flex: 1,
    paddingTop: 0,
  },
  priceBadge: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: 'rgba(53, 50, 50, 0.91)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  priceText: {
    color: colors.primary,
    fontWeight: 'bold',
    fontSize: typography.body,
  },
  specialTitle: {
    color: colors.textPrimary,
    fontSize: typography.lg,
    fontWeight: '600',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  shopName: {
    color: colors.textMuted,
    fontSize: typography.sm,
    marginTop: 4,
  },
  descText: {
    color: colors.textSecondary,
    fontSize: typography.sm,
    marginTop: 12,
  },
  smallBottomRow: {
    marginTop: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingRight: 5,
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
    flexDirection: 'row',
    gap: 4,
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
  comingSoonSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  comingSoonIconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 176, 0, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 0, 0.15)',
    boxShadow: '0px 2px 100px rgba(255, 176, 0, 0.2)',
  },
  comingSoonTitle: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    // marginBottom: 12,
  },
  comingSoonSubTitle: {
    color: colors.primary,
    fontSize: 26,
    fontWeight: '800',
    fontStyle: 'italic',
    textAlign: 'center',
    marginBottom: 15,
  },
  comingSoonPlaceText: {
    color: colors.primary,
    fontSize: typography.sm,
    // fontWeight: '700',
    textAlign: 'center',
    marginTop: 15,
    marginBottom: 80,
    // backgroundColor: 'rgba(255, 176, 0, 0.08)',
    // paddingHorizontal: 16,
    // paddingVertical: 6,
    // borderRadius: 20,
    // borderWidth: 1,
    // borderColor: 'rgba(255, 176, 0, 0.12)',
  },
  comingSoonSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.body,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 40,
  },
  comingSoonButton: {
    width: '100%',
    backgroundColor: colors.primary,
    height: 56,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  comingSoonButtonText: {
    color: colors.black,
    // fontSize: typography.md,
    fontWeight: 'bold',
  },
  //---New
  promoBanner: {
    width: 320,
    height: 140,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    position: 'relative',
  },
  promoBannerBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
  },
  promoBannerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    justifyContent: 'space-between',
    zIndex: 1,
    gap: 12,
  },
  promoBannerText: {
    flex: 1,
    gap: 8,
  },
  promoBannerTitle: {
    color: colors.textPrimary,
    fontSize: typography.md,
    fontWeight: '700',
    lineHeight: 20,
  },
  promoCodeChip: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 176, 0, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 0, 0.5)',
  },
  promoCodeChipText: {
    color: colors.primary,
    fontSize: typography.sm,
    fontWeight: 'bold',
    letterSpacing: 0.4,
  },
  promoExpiry: {
    color: colors.textMuted,
    fontSize: typography.sm,
    fontWeight: '500',
  },
  promoBannerDiscount: {
    marginLeft: 2,
  },
  discountGradient: {
    // width: 80,
    paddingHorizontal: 10,
    height: 80,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  discountValue: {
    color: colors.black,
    fontSize: typography.displayXl,
    fontWeight: '900',
    lineHeight: 32,
  },
  discountLabel: {
    color: colors.black,
    fontSize: typography.sm,
    fontWeight: 'bold',
    letterSpacing: 0.8,
  },
  restaurantList: {
    paddingHorizontal: layout.screenPadding,
    gap: 16,
  },
  restaurantCard: {
    backgroundColor: colors.glass,
    padding: 16,
    borderRadius: 24,
    flexDirection: 'row',
    gap: 16,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  restaurantImage: {
    width: 80,
    height: 80,
    borderRadius: 8,
  },
  restaurantInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  restaurantHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  restaurantName: {
    color: colors.textPrimary,
    fontSize: typography.md,
    fontWeight: 'bold',
  },
  restaurantDetails: {
    color: colors.textMuted,
    fontSize: typography.sm,
    marginTop: 4,
    marginBottom: 8,
  },
  restaurantBadges: {
    flexDirection: 'row',
    gap: 12,
  },
  badge: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    color: colors.textSecondary,
    fontSize: typography.sm,
    fontWeight: 'bold',
  },
  sheetWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: colors.overlayDarkStrong,
  },
  sheetContainer: {
    backgroundColor: colors.surfaceDark,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 12,
    paddingBottom: 24,
    overflow: 'hidden',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 46,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 12,
  },
  sheetTitle: {
    color: colors.textPrimary,
    fontSize: typography.lg,
    fontWeight: '700',
    marginBottom: 12,
  },
  sheetList: {
    gap: 12,
  },
  addressOption: {
    backgroundColor: colors.glass,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    padding: 14,
    overflow: 'hidden',
  },
  addressOptionActive: {
    borderColor: 'rgba(255, 176, 0, 0.45)',
    backgroundColor: 'rgba(255, 176, 0, 0.08)',
  },
  addressOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  addressTag: {
    color: colors.textPrimary,
    fontSize: typography.md,
    fontWeight: '600',
  },
  addressLine: {
    color: colors.textMuted,
    fontSize: typography.sm,
    lineHeight: 18,
  },
  addressSelectedBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  addressSelectedBadgeText: {
    color: colors.black,
    fontSize: typography.caption,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  useLocationCard: {
    backgroundColor: colors.glass,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    overflow: 'hidden',
  },
  useLocationTitle: {
    color: colors.primary,
    fontSize: typography.md,
    fontWeight: '700',
  },
  useLocationSub: {
    color: colors.textMuted,
    fontSize: typography.sm,
    marginTop: 4,
  },
  manageAddressButton: {
    marginTop: 16,
    alignItems: 'center',
  },
  manageAddressText: {
    color: colors.primary,
    fontSize: typography.body,
    fontWeight: '600',
  },
  // ── Chef's Recommendation ────────────────────────────────────────────────────
  chefsPickCard: {
    marginHorizontal: layout.screenPadding,
    backgroundColor: colors.glass,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    overflow: 'hidden',
  },
  chefsPickImageWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
    overflow: 'hidden',
  },
  chefsPickImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  chefsPickContent: {
    padding: 20,
    gap: 10,
  },
  chefsPickMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chefsChoiceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  chefsChoiceBadgeText: {
    color: colors.primary,
    fontSize: typography.caption,
    fontWeight: '800',
    letterSpacing: 1,
  },
  chefsChoiceSep: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  chefsChoiceRestaurant: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '600',
    maxWidth: 130,
  },
  chefsPickRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,176,0,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.28)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chefsPickRatingText: {
    color: colors.primary,
    fontSize: typography.sm,
    fontWeight: '700',
  },
  chefsPickName: {
    color: colors.textPrimary,
    fontSize: typography.xxl,
    fontWeight: '800',
    lineHeight: 30,
    letterSpacing: -0.3,
  },
  chefsPickDesc: {
    color: colors.textSecondary,
    fontSize: typography.body,
    lineHeight: 20,
  },
  chefsPickFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  chefsPickPrice: {
    color: colors.primary,
    fontSize: typography.xxl,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  chefsPickOrderBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 999,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  chefsPickOrderBtnText: {
    color: colors.black,
    fontSize: typography.md,
    fontWeight: 'bold',
  },

  // --- EXCLUSIVE OFFERS ---
  offerCard: {
    maxWidth: 300,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 24,
    position: 'relative',
    overflow: 'hidden',
  },
  offerGlowBlob: {
    position: 'absolute',
    top: -16,
    right: -16,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255, 173, 58, 0.2)', // Same as bg-primary/20
    opacity: 0.5,
    // In React Native, true blur requires @react-native-community/blur on an absolute layer
    // but a soft low-opacity circle perfectly mimics the radial glow effect here
  },
  offerTag: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  offerTitle: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
  },
  offerDesc: {
    color: '#94a3b8',
    fontSize: 14,
    marginBottom: 16,
  },
  offerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  offerActionText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },

  // ── New Arrivals (Horizontal Scroll) ─────────────────────────────────────────
  newArrivalScrollContent: {
    paddingRight: 48,
    gap: 14,
  },
  newArrivalCard: {
    width: 300,
    backgroundColor: colors.glass,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    padding: 12,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  newArrivalImageWrap: {
    width: '100%',
    aspectRatio: 1.5,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surfaceCardDark,
    position: 'relative',
  },
  newArrivalImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  newArrivalDietBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 4,
    padding: 2,
  },
  newBadgePill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  newBadgePillText: {
    color: colors.black,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  newArrivalInfo: {
    marginTop: 10,
    gap: 3,
  },
  newArrivalName: {
    color: colors.textPrimary,
    fontSize: typography.lg,
    fontWeight: '600',
    lineHeight: 23,
  },
  newArrivalShop: {
    color: colors.textMuted,
    fontSize: typography.sm,
    marginTop: 2,
  },
  newArrivalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  newArrivalPrice: {
    color: colors.primary,
    fontSize: typography.lg,
    fontWeight: '800',
  },
  vegIndicator: {
    height: 15,
    width: 15,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 3.5,
    borderWidth: 1.2,
    borderColor: colors.veg,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  nonVegIndicator: {
    height: 15,
    width: 15,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 3.5,
    borderWidth: 1.2,
    borderColor: colors.nonVeg,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  newArrivalAddBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButtonSmallText: {
    color: colors.background,
    fontSize: typography.sm,
    fontWeight: '700',
  },
});
