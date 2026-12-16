using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Threading;

namespace DienMayVietApp
{
    public partial class MainWindow : Window
    {
        private readonly CookieContainer _cookieContainer = new();
        private readonly HttpClient _http;
        private readonly JsonSerializerOptions _jsonOpts = new() { PropertyNameCaseInsensitive = true };

        private UserModel _currentUser = null;

        private List<ProductModel> _cachedProducts = new();
        private List<CartItemModel> _cachedCart = new();
        private List<CampaignModel> _cachedCampaigns = new();
        private List<PromotionModel> _cachedPromos = new();
        private List<AddressModel> _cachedAddresses = new();
        private List<OrderModel> _cachedOrders = new();
        private List<NotificationModel> _cachedNotifs = new();
        private List<ReviewModel> _cachedReviews = new();

        private string _activeCategory = "";
        private string _activeOrderStatusFilter = "ALL";
        private string _selectedVoucherCode = "";
        private string _homeCampaignFilter = "ALL";
        private string _vpCampaignFilter = "ALL";
        private string _vpTypeFilter = "ALL";
        private bool _isUpdatingUi = false;
        private readonly HashSet<int> _selectedCartIds = new();
        private readonly HashSet<int> _uncheckedCartIds = new();
        private readonly List<CartItemModel> _guestCart = new();
        private readonly List<string> _guestInvoiceCodes = new();
        private int _nextGuestCartId = -1;
        private DispatcherTimer _toastCountdownTimer;
        private DateTime _toastExpireUtc;
        private double _toastTotalMs = 4200;
        private ProductModel _detailProduct = null;
        private OrderModel _selectedOrder = null;
        private int _detailQty = 1;
        private int _lastTopNotifId = -1;
        private string _currentView = "Shop";
        private string _snapProducts = "";
        private string _snapPromos = "";
        private string _snapCart = "";
        private string _snapNotifs = "";
        private string _snapOrders = "";
        private string _snapAddresses = "";
        private string _snapReviews = "";

        private DispatcherTimer _syncTimer;

        private static readonly Brush GreenBrush = new SolidColorBrush(Color.FromRgb(167, 25, 43));
        private static readonly Brush GreenDarkBrush = new SolidColorBrush(Color.FromRgb(139, 21, 37));
        private static readonly Brush MintSoftBrush = new SolidColorBrush(Color.FromRgb(255, 241, 242));
        private static readonly Brush MintBorderBrush = new SolidColorBrush(Color.FromRgb(232, 223, 225));
        private static readonly Brush DarkTextBrush = new SolidColorBrush(Color.FromRgb(38, 33, 38));
        private static readonly Brush MutedTextBrush = new SolidColorBrush(Color.FromRgb(100, 116, 139));
        private static readonly Brush RedAccentBrush = new SolidColorBrush(Color.FromRgb(192, 37, 55));

        public MainWindow()
        {
            _http = new HttpClient(new HttpClientHandler { UseCookies = true, CookieContainer = _cookieContainer })
            {
                BaseAddress = new Uri("http://localhost:3000")
            };
            InitializeComponent();
            BuildCategoryFilterChips();
            BuildOrderFilterPills();

            Loaded += async (s, e) =>
            {
                UpdateResponsiveGridColumns();
                await EnsureBackendServerRunningAsync();
                await AuthenticateDefaultDemoUserAsync();
                UpdateAuthUIState();
                await LoadAppDataAsync();

                _syncTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(4) };
                _syncTimer.Tick += async (ts, te) => await LoadAppDataAsync(true);
                _syncTimer.Start();
            };
        }

        private async Task AuthenticateDefaultDemoUserAsync()
        {
            try
            {
                var payload = new { username = "khachhang1", password = "123456", required_role = "Customer" };
                var res = await _http.PostAsync("/api/auth/login", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
                if (!res.IsSuccessStatusCode) return;
                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("success", out var ok) && ok.GetBoolean() && doc.RootElement.TryGetProperty("user", out var uEl))
                {
                    _currentUser = JsonSerializer.Deserialize<UserModel>(uEl.GetRawText(), _jsonOpts);
                }
            }
            catch { }
        }

        private void Window_SizeChanged(object sender, SizeChangedEventArgs e) => UpdateResponsiveGridColumns();

        private void UpdateResponsiveGridColumns()
        {
            int cols = ActualWidth >= 1420 ? 5 : (ActualWidth >= 1120 ? 4 : 3);
            if (ProductCardsGrid != null && ProductCardsGrid.Columns != cols)
            {
                ProductCardsGrid.Columns = cols;
            }
            if (WishlistCardsGrid != null && WishlistCardsGrid.Columns != cols)
            {
                WishlistCardsGrid.Columns = cols;
            }
        }

        private async Task EnsureBackendServerRunningAsync()
        {
            try
            {
                var res = await _http.GetAsync("/api/app/data/0");
                if (res.IsSuccessStatusCode) return;
            }
            catch
            {
                try
                {
                    string serverDir = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..", "..", ".."));
                    if (!File.Exists(Path.Combine(serverDir, "server.js")))
                    {
                        serverDir = @"D:\CNPM\ElectronicsStoreDemo";
                    }
                    if (File.Exists(Path.Combine(serverDir, "server.js")))
                    {
                        var psi = new ProcessStartInfo
                        {
                            FileName = "node",
                            Arguments = "server.js",
                            WorkingDirectory = serverDir,
                            CreateNoWindow = true,
                            UseShellExecute = false
                        };
                        Process.Start(psi);
                        await Task.Delay(1500);
                    }
                }
                catch { }
            }
        }

        private static string Vnd(double amount) => string.Format("{0:N0} ₫", amount).Replace(",", ".");

        private void ShowToast(string message, bool isError = false, bool showCartAction = false, int durationMs = 4200)
        {
            if (TxtToastTitle != null)
            {
                TxtToastTitle.Text = isError ? "⚠️ Cảnh báo nghiệp vụ" : (showCartAction ? "🛒 Đã cập nhật Giỏ hàng!" : "🔔 Thông báo Điện Máy Việt");
                TxtToastTitle.Foreground = new SolidColorBrush(isError ? Color.FromRgb(192, 37, 55) : Color.FromRgb(167, 25, 43));
            }
            TxtToastMessage.Text = message;
            BtnToastGoCart.Visibility = showCartAction && !isError ? Visibility.Visible : Visibility.Collapsed;

            Color baseBorder = isError ? Color.FromRgb(220, 38, 38) : Color.FromRgb(167, 25, 43);
            Color pulseBorder = isError ? Color.FromRgb(252, 165, 165) : Color.FromRgb(226, 165, 173);
            Color baseBg = isError ? Color.FromRgb(254, 242, 242) : Color.FromRgb(255, 255, 255);
            Color pulseBg = isError ? Color.FromRgb(254, 226, 226) : Color.FromRgb(255, 241, 242);

            var bgBrush = new SolidColorBrush(baseBg);
            var borderBrush = new SolidColorBrush(baseBorder);
            ToastBanner.Background = bgBrush;
            ToastBanner.BorderBrush = borderBrush;
            ToastProgressBar.Foreground = new SolidColorBrush(baseBorder);
            ToastBanner.Visibility = Visibility.Visible;

            // Hiệu ứng thẻ nổi nhấp nháy viền + nền góc phải giống y hệt Pulse Toast trên Web Mua Hàng
            var blinkBg = new ColorAnimation
            {
                From = pulseBg,
                To = baseBg,
                Duration = TimeSpan.FromMilliseconds(280),
                AutoReverse = true,
                RepeatBehavior = new RepeatBehavior(3)
            };
            var blinkBorder = new ColorAnimation
            {
                From = baseBorder,
                To = pulseBorder,
                Duration = TimeSpan.FromMilliseconds(280),
                AutoReverse = true,
                RepeatBehavior = new RepeatBehavior(3)
            };
            bgBrush.BeginAnimation(SolidColorBrush.ColorProperty, blinkBg);
            borderBrush.BeginAnimation(SolidColorBrush.ColorProperty, blinkBorder);

            // Tự động tắt theo thời gian + thanh đếm ngược (người dùng vẫn tắt tay bất cứ lúc nào)
            _toastTotalMs = Math.Max(1500, durationMs);
            _toastExpireUtc = DateTime.UtcNow.AddMilliseconds(_toastTotalMs);
            ToastProgressBar.Value = 100;

            if (_toastCountdownTimer == null)
            {
                _toastCountdownTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(50) };
                _toastCountdownTimer.Tick += (s, e) =>
                {
                    double rem = (_toastExpireUtc - DateTime.UtcNow).TotalMilliseconds;
                    if (rem <= 0)
                    {
                        _toastCountdownTimer.Stop();
                        ToastBanner.Visibility = Visibility.Collapsed;
                    }
                    else
                    {
                        ToastProgressBar.Value = Math.Max(0, Math.Min(100, (rem / _toastTotalMs) * 100.0));
                    }
                };
            }
            _toastCountdownTimer.Stop();
            _toastCountdownTimer.Start();
        }

        private void BtnCloseToast_Click(object sender, RoutedEventArgs e)
        {
            _toastCountdownTimer?.Stop();
            ToastBanner.Visibility = Visibility.Collapsed;
        }

        private void BtnToastGoCart_Click(object sender, RoutedEventArgs e)
        {
            _toastCountdownTimer?.Stop();
            ToastBanner.Visibility = Visibility.Collapsed;
            SwitchView("Cart");
        }

        // ==============================================================================
        // ĐIỀU HƯỚNG GIỮA CÁC MÀN HÌNH
        // ==============================================================================
        private void SwitchView(string viewName)
        {
            _currentView = viewName;
            ViewShop.Visibility = viewName == "Shop" ? Visibility.Visible : Visibility.Collapsed;
            ViewProductDetail.Visibility = viewName == "Detail" ? Visibility.Visible : Visibility.Collapsed;
            ViewWishlist.Visibility = viewName == "Wishlist" ? Visibility.Visible : Visibility.Collapsed;
            ViewCart.Visibility = viewName == "Cart" ? Visibility.Visible : Visibility.Collapsed;
            ViewNotifs.Visibility = viewName == "Notifs" ? Visibility.Visible : Visibility.Collapsed;
            ViewOrders.Visibility = viewName == "Orders" ? Visibility.Visible : Visibility.Collapsed;
            ViewAccount.Visibility = viewName == "Account" ? Visibility.Visible : Visibility.Collapsed;

            var primaryStyle = (Style)FindResource("PrimaryPillButton");
            var outlineStyle = (Style)FindResource("OutlineButton");

            BtnNavShop.Style = (viewName == "Shop" || viewName == "Detail") ? primaryStyle : outlineStyle;
            BtnNavWishlist.Style = viewName == "Wishlist" ? primaryStyle : outlineStyle;
            BtnNavNotifs.Style = viewName == "Notifs" ? primaryStyle : outlineStyle;
            BtnNavCart.Style = viewName == "Cart" ? primaryStyle : outlineStyle;
            BtnNavOrders.Style = viewName == "Orders" ? primaryStyle : outlineStyle;
            BtnNavAccount.Style = viewName == "Account" ? primaryStyle : outlineStyle;

            UpdateQuickReturnInvoiceBar();
            if (viewName == "Notifs") _ = DanhDauDaDocThongBaoAsync();
        }

        private void UpdateQuickReturnInvoiceBar()
        {
            if (BarQuickReturnInvoice == null) return;
            int qtySum = _cachedCart.Sum(c => c.quantity);
            double subSum = _cachedCart.Sum(c => c.price * c.quantity);
            bool showBar = qtySum > 0 && (_currentView == "Shop" || _currentView == "Detail" || _currentView == "Wishlist");
            BarQuickReturnInvoice.Visibility = showBar ? Visibility.Visible : Visibility.Collapsed;
            if (showBar && TxtQuickReturnInvoiceSummary != null)
            {
                TxtQuickReturnInvoiceSummary.Text = $"🛒 Đang chọn {qtySum} món trong hóa đơn đặt hàng (Tạm tính: {Vnd(subSum)})";
            }
        }

        private void Logo_Click(object sender, MouseButtonEventArgs e) => SwitchView("Shop");
        private void NavShop_Click(object sender, RoutedEventArgs e) => SwitchView("Shop");
        private void NavWishlist_Click(object sender, RoutedEventArgs e) => SwitchView("Wishlist");
        private void NavNotifs_Click(object sender, RoutedEventArgs e) => SwitchView("Notifs");
        private void NavCart_Click(object sender, RoutedEventArgs e) => SwitchView("Cart");
        private void NavOrders_Click(object sender, RoutedEventArgs e) => SwitchView("Orders");
        private void NavAccount_Click(object sender, RoutedEventArgs e) => SwitchView("Account");
        private void HeaderUser_Click(object sender, MouseButtonEventArgs e) => SwitchView("Account");
        private void BtnBackToShop_Click(object sender, RoutedEventArgs e) => SwitchView("Shop");

        // ==============================================================================
        // ĐĂNG NHẬP, ĐĂNG KÝ & ĐĂNG XUẤT
        // ==============================================================================
        private void UpdateAuthUIState()
        {
            if (_currentUser != null)
            {
                PanelHeaderGuest.Visibility = Visibility.Collapsed;
                PanelHeaderUser.Visibility = Visibility.Visible;
                TxtHeaderUserName.Text = "👤 " + _currentUser.full_name;

                AccountGuestCard.Visibility = Visibility.Collapsed;
                AccountLoggedInGrid.Visibility = Visibility.Visible;

                TxtProfName.Text = _currentUser.full_name;
                TxtProfPhone.Text = _currentUser.phone;
                TxtProfEmail.Text = _currentUser.email;
                if (TxtProfTaxCode != null) TxtProfTaxCode.Text = string.IsNullOrWhiteSpace(_currentUser.tax_code) ? $"8012345{_currentUser.user_id:000}" : _currentUser.tax_code;
                TxtAddrName.Text = _currentUser.full_name;
                TxtAddrPhone.Text = _currentUser.phone;
            }
            else
            {
                PanelHeaderGuest.Visibility = Visibility.Visible;
                PanelHeaderUser.Visibility = Visibility.Collapsed;

                AccountGuestCard.Visibility = Visibility.Visible;
                AccountLoggedInGrid.Visibility = Visibility.Collapsed;
            }
        }

        private void OpenAuthDialog(bool registerTab)
        {
            var dlg = new AuthWindow(_http, registerTab) { Owner = this };
            if (dlg.ShowDialog() == true && dlg.AuthenticatedUser != null)
            {
                _currentUser = dlg.AuthenticatedUser;
                _lastTopNotifId = -1;
                UpdateAuthUIState();
                ShowToast($"👋 Xin chào {_currentUser.full_name}! Chúc bạn mua sắm vui vẻ tại Điện Máy Việt.");
                _ = LoadAppDataAsync();
            }
        }

        private void BtnOpenLogin_Click(object sender, RoutedEventArgs e) => OpenAuthDialog(false);
        private void BtnOpenRegister_Click(object sender, RoutedEventArgs e) => OpenAuthDialog(true);

        private async void BtnLogout_Click(object sender, RoutedEventArgs e)
        {
            try { await _http.PostAsync("/api/app/logout", new StringContent("{}", Encoding.UTF8, "application/json")); } catch { }
            _currentUser = null;
            _selectedOrder = null;
            _activeOrderStatusFilter = "ALL";
            _cachedCart.Clear();
            _guestCart.Clear();
            _guestInvoiceCodes.Clear();
            _selectedCartIds.Clear();
            _uncheckedCartIds.Clear();
            _selectedVoucherCode = "";
            _cachedOrders.Clear();
            _cachedAddresses.Clear();
            _cachedNotifs.Clear();
            _lastTopNotifId = -1;

            // Xóa sạch thông tin cá nhân & chi tiết hóa đơn của tài khoản cũ để trở về khách lẻ hoàn toàn mới
            if (TxtGuestName != null) TxtGuestName.Text = "";
            if (TxtGuestPhone != null) TxtGuestPhone.Text = "";
            if (TxtNewCheckoutAddress != null) TxtNewCheckoutAddress.Text = "";
            if (TxtProfName != null) TxtProfName.Text = "";
            if (TxtProfPhone != null) TxtProfPhone.Text = "";
            if (TxtProfEmail != null) TxtProfEmail.Text = "";
            if (TxtProfTaxCode != null) TxtProfTaxCode.Text = "";
            if (TxtAddrName != null) TxtAddrName.Text = "";
            if (TxtAddrPhone != null) TxtAddrPhone.Text = "";
            ClearOrderRightCorner();

            UpdateAuthUIState();
            ShowToast("Bạn đã đăng xuất tài khoản. Hiện đang ở chế độ khách lẻ hoàn toàn mới.");
            await LoadAppDataAsync();
            SwitchView("Shop");
        }

        private bool IsUserInteractingWithInput()
        {
            var focused = Keyboard.FocusedElement;
            if (focused is TextBox || focused is PasswordBox || focused is ComboBox) return true;
            if (CboCheckoutAddress != null && CboCheckoutAddress.IsDropDownOpen) return true;
            if (OverlayVoucherPicker != null && OverlayVoucherPicker.Visibility == Visibility.Visible) return true;
            return false;
        }

        // ==============================================================================
        // NẠP DỮ LIỆU ĐỒNG BỘ VỚI CSDL
        // ==============================================================================
        private async Task LoadAppDataAsync(bool isBackground = false)
        {
            try
            {
                int uid = _currentUser != null ? _currentUser.user_id : 0;
                string guestQuery = (uid == 0 && _guestInvoiceCodes.Count > 0)
                    ? "?guestCodes=" + Uri.EscapeDataString(string.Join(",", _guestInvoiceCodes))
                    : "";
                var res = await _http.GetAsync($"/api/app/data/{uid}{guestQuery}");
                if (res.StatusCode == HttpStatusCode.Unauthorized && _currentUser != null)
                {
                    _currentUser = null;
                    UpdateAuthUIState();
                    res = await _http.GetAsync("/api/app/data/0");
                }
                if (!res.IsSuccessStatusCode) return;

                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (!doc.RootElement.GetProperty("success").GetBoolean()) return;

                var payload = JsonSerializer.Deserialize<AppDataPayload>(doc.RootElement.GetProperty("data").GetRawText(), _jsonOpts);
                if (payload == null) return;

                _cachedProducts = payload.products ?? new();
                _cachedCampaigns = payload.campaigns ?? new();
                _cachedPromos = payload.promotions ?? new();
                _cachedAddresses = payload.addresses ?? new();
                _cachedNotifs = payload.notifications ?? new();
                _cachedReviews = payload.reviews ?? new();

                if (_currentUser != null)
                {
                    _cachedCart = payload.cart ?? new();
                    _cachedOrders = payload.myOrders ?? new();
                }
                else
                {
                    // Chế độ khách không cần đăng nhập: giữ giỏ hàng cục bộ & đồng bộ giá/tồn kho mới nhất
                    foreach (var g in _guestCart)
                    {
                        var freshP = _cachedProducts.FirstOrDefault(p => p.product_id == g.product_id);
                        if (freshP != null)
                        {
                            g.product_name = freshP.product_name;
                            g.price = freshP.price;
                            g.stock_quantity = freshP.stock_quantity;
                            g.category = freshP.category;
                            g.image_url = freshP.image_url;
                        }
                    }
                    _cachedCart = _guestCart.ToList();
                    await RefreshGuestOrdersAsync();
                }

                if (_cachedNotifs.Count > 0)
                {
                    int topId = _cachedNotifs[0].notif_id;
                    if (_lastTopNotifId != -1 && topId > _lastTopNotifId)
                    {
                        ShowToast($"🔔 {_cachedNotifs[0].title}: {_cachedNotifs[0].message}");
                    }
                    _lastTopNotifId = topId;
                }

                int unreadNotifs = _cachedNotifs.Count(n => n.is_read == 0);
                int wishCount = _cachedProducts.Count(p => p.is_wishlisted);
                int cartQtyCount = _cachedCart.Sum(c => c.quantity);

                BtnNavCart.Content = $"🛒 Giỏ hàng ({cartQtyCount})";
                BtnNavNotifs.Content = unreadNotifs > 0 ? $"🔔 Thông báo ({unreadNotifs})" : "🔔 Thông báo";
                BtnNavWishlist.Content = $"❤️ Yêu thích ({wishCount})";
                UpdateQuickReturnInvoiceBar();

                string sProducts = JsonSerializer.Serialize(_cachedProducts);
                string sPromos = JsonSerializer.Serialize(new { _cachedCampaigns, _cachedPromos });
                string sCart = JsonSerializer.Serialize(_cachedCart);
                string sNotifs = JsonSerializer.Serialize(_cachedNotifs);
                string sOrders = JsonSerializer.Serialize(_cachedOrders);
                string sAddresses = JsonSerializer.Serialize(_cachedAddresses);
                string sReviews = JsonSerializer.Serialize(_cachedReviews);
                bool busy = isBackground && IsUserInteractingWithInput();

                // Khi đồng bộ nền (isBackground=true): CHỈ render lại phần thật sự thay đổi, KHÔNG reset input/ComboBox/scroll!
                if (!isBackground || sPromos != _snapPromos)
                {
                    _snapPromos = sPromos;
                    RenderVoucherStrip();
                }
                if (!isBackground || (sProducts != _snapProducts && !busy))
                {
                    _snapProducts = sProducts;
                    TimKiemSanPham();
                    RenderWishlistCards();
                }
                if (!isBackground || (sCart != _snapCart && !busy))
                {
                    _snapCart = sCart;
                    RenderCartAndCheckout();
                }
                if (!isBackground || sNotifs != _snapNotifs)
                {
                    _snapNotifs = sNotifs;
                    RenderNotifications();
                }
                if (!isBackground || (sOrders != _snapOrders && !busy))
                {
                    _snapOrders = sOrders;
                    RenderOrdersView();
                }
                if (!isBackground || (sAddresses != _snapAddresses && !busy))
                {
                    _snapAddresses = sAddresses;
                    RenderAddressesView();
                }

                if (_currentView == "Detail" && _detailProduct != null && (!isBackground || sReviews != _snapReviews))
                {
                    _snapReviews = sReviews;
                    var fresh = _cachedProducts.FirstOrDefault(p => p.product_id == _detailProduct.product_id);
                    if (fresh != null)
                    {
                        _detailProduct = fresh;
                        RenderDetailReviews(fresh.product_id);
                    }
                }
                else if (!isBackground)
                {
                    _snapReviews = sReviews;
                }
            }
            catch { }
        }

        private async Task RefreshGuestOrdersAsync()
        {
            if (_guestInvoiceCodes.Count == 0)
            {
                _cachedOrders = new();
                return;
            }
            try
            {
                var payload = new { invoice_codes = _guestInvoiceCodes, phone = "" };
                var res = await _http.PostAsync("/api/app/guest-orders", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
                if (!res.IsSuccessStatusCode) return;
                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.GetProperty("success").GetBoolean())
                {
                    _cachedOrders = JsonSerializer.Deserialize<List<OrderModel>>(doc.RootElement.GetProperty("data").GetRawText(), _jsonOpts) ?? new();
                }
            }
            catch { }
        }

        private static string GetNormalizedPromoType(PromotionModel pr)
        {
            if (pr == null) return "NO_CONDITION";
            string t = (pr.promo_type ?? "").Trim().ToUpperInvariant();
            if (t == "COMBO_QTY") return "COMBO_QTY";
            if (t == "PRODUCT") return "PRODUCT";
            if (t == "ORDER_TOTAL" || pr.min_order_value > 0) return "ORDER_TOTAL";
            return "NO_CONDITION";
        }

        private (bool ok, double discount, string hint) TinhTienGiamVoucher(PromotionModel pr, List<CartItemModel> selectedItems)
        {
            double subtotal = selectedItems.Sum(i => i.price * i.quantity);
            if (pr == null)
                return (true, 0, "Hỗ trợ đủ 4 loại Voucher: Không điều kiện, Theo tổng đơn, Theo sản phẩm, Combo số lượng.");

            if (subtotal <= 0)
                return (false, 0, $"Đã chọn mã {pr.promo_code} (-{pr.discount_percent}%). Tích chọn sản phẩm bên trái để tính giảm giá.");

            if (pr.usage_limit > 0 && pr.used_order_count >= pr.usage_limit)
                return (false, 0, $"Mã {pr.promo_code} đã hết lượt sử dụng ({pr.used_order_count}/{pr.usage_limit}).");

            double CapDisc(double raw) => pr.max_discount_amount > 0 ? Math.Min(raw, pr.max_discount_amount) : raw;
            string capNote = pr.max_discount_amount > 0 ? $" (tối đa {Vnd(pr.max_discount_amount)})" : "";

            string pType = GetNormalizedPromoType(pr);
            if (pType == "COMBO_QTY")
            {
                int minQ = Math.Max(2, pr.min_qty);
                int curQ = selectedItems.Sum(i => i.quantity);
                if (curQ < minQ)
                    return (false, 0, $"Mã {pr.promo_code} yêu cầu mua gộp tối thiểu {minQ} sản phẩm (hiện chọn {curQ} SP).");
                double comboDisc = CapDisc(Math.Round(subtotal * pr.discount_percent / 100.0));
                return (true, comboDisc, $"✓ Đủ Combo >= {minQ} sản phẩm: Giảm {Vnd(comboDisc)}{capNote}");
            }

            if (pType == "PRODUCT")
            {
                var detailSet = (pr.details != null && pr.details.Count > 0)
                    ? new HashSet<int>(pr.details.Select(d => d.product_id))
                    : null;
                var matched = selectedItems.Where(i =>
                    pr.target_product_id > 0
                        ? i.product_id == pr.target_product_id
                        : (!string.IsNullOrEmpty(pr.target_category)
                            ? string.Equals(i.category, pr.target_category, StringComparison.OrdinalIgnoreCase)
                            : (detailSet == null || detailSet.Contains(i.product_id)))
                ).ToList();

                string targetName = !string.IsNullOrWhiteSpace(pr.target_product_name)
                    ? pr.target_product_name
                    : (!string.IsNullOrWhiteSpace(pr.target_category) ? $"Danh mục {pr.target_category}" : "sản phẩm chỉ định");
                if (matched.Count == 0)
                    return (false, 0, $"Mã {pr.promo_code} chỉ áp dụng cho {targetName}. Giỏ đã chọn chưa có sản phẩm phù hợp.");

                double eligSum = matched.Sum(i => i.price * i.quantity);
                double disc = CapDisc(Math.Round(eligSum * pr.discount_percent / 100.0));
                return (true, disc, $"✓ Áp dụng mã {pr.promo_code} ({targetName}): Giảm {Vnd(disc)}{capNote}");
            }

            if (pType == "ORDER_TOTAL" && pr.min_order_value > 0)
            {
                if (subtotal < pr.min_order_value)
                {
                    double missing = pr.min_order_value - subtotal;
                    return (false, 0, $"Mã {pr.promo_code} áp dụng cho đơn từ {Vnd(pr.min_order_value)}. Cần chọn thêm {Vnd(missing)}.");
                }
                double disc = CapDisc(Math.Round(subtotal * pr.discount_percent / 100.0));
                return (true, disc, $"✓ Đủ điều kiện đơn từ {Vnd(pr.min_order_value)}: Giảm {Vnd(disc)}{capNote}");
            }

            double freeDisc = CapDisc(Math.Round(subtotal * pr.discount_percent / 100.0));
            return (true, freeDisc, $"✓ Áp dụng thành công mã không điều kiện {pr.promo_code}: Giảm {Vnd(freeDisc)}");
        }

        // ==============================================================================
        // VOUCHER STRIP (ĐẦY ĐỦ 3 LOẠI KHUYẾN MÃI)
        // ==============================================================================
        private void RenderVoucherStrip()
        {
            if (TxtHeroCampName != null && TxtHeroCampSub != null)
            {
                if (_cachedCampaigns != null && _cachedCampaigns.Count > 0)
                {
                    var cp = _cachedCampaigns[0];
                    TxtHeroCampName.Text = cp.campaign_name;
                    TxtHeroCampSub.Text = $"{cp.campaign_code} ({cp.start_date} → {cp.end_date}) • {_cachedPromos.Count} mã ưu đãi";
                }
                else
                {
                    TxtHeroCampName.Text = "Chưa có chương trình khuyến mãi";
                    TxtHeroCampSub.Text = "Admin hiện chưa mở chương trình khuyến mãi nào";
                }
            }
            if (HomeCampaignTabsPanel != null)
            {
                HomeCampaignTabsPanel.Children.Clear();
                void AddCampTab(string label, string cid)
                {
                    bool act = _homeCampaignFilter == cid;
                    var b = new Button
                    {
                        Content = label,
                        Margin = new Thickness(0, 0, 6, 4),
                        Padding = new Thickness(11, 4, 11, 4),
                        FontSize = 11.5,
                        FontWeight = act ? FontWeights.Bold : FontWeights.SemiBold,
                        Cursor = Cursors.Hand,
                        Background = act ? GreenDarkBrush : Brushes.White,
                        Foreground = act ? Brushes.White : DarkTextBrush,
                        BorderBrush = act ? GreenDarkBrush : MintBorderBrush,
                        BorderThickness = new Thickness(1)
                    };
                    var tpl = new ControlTemplate(typeof(Button));
                    var bd = new FrameworkElementFactory(typeof(Border));
                    bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
                    bd.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Button.BorderBrushProperty));
                    bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));
                    bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
                    bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
                    var cp2 = new FrameworkElementFactory(typeof(ContentPresenter));
                    cp2.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
                    cp2.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
                    bd.AppendChild(cp2);
                    tpl.VisualTree = bd;
                    b.Template = tpl;
                    b.Click += (s, e) => { _homeCampaignFilter = cid; RenderVoucherStrip(); };
                    HomeCampaignTabsPanel.Children.Add(b);
                }
                AddCampTab($"Tất cả ({_cachedPromos.Count})", "ALL");
                foreach (var cp in _cachedCampaigns)
                {
                    int cnt = _cachedPromos.Count(p => p.campaign_id == cp.campaign_id);
                    AddCampTab($"🎉 {cp.campaign_name} ({cnt})", cp.campaign_id.ToString());
                }
            }

            VoucherStripPanel.Children.Clear();
            var visiblePromos = _homeCampaignFilter == "ALL"
                ? _cachedPromos
                : _cachedPromos.Where(p => p.campaign_id.ToString() == _homeCampaignFilter).ToList();
            if (visiblePromos == null || visiblePromos.Count == 0)
            {
                VoucherStripPanel.Children.Add(new TextBlock
                {
                    Text = "Hiện chưa có mã khuyến mãi nào trong chương trình này.",
                    Foreground = Brushes.Gray,
                    FontSize = 12,
                    Margin = new Thickness(4, 8, 4, 8)
                });
                return;
            }
            foreach (var pr in visiblePromos)
            {
                string pType = GetNormalizedPromoType(pr);
                bool isOrderTotal = pType == "ORDER_TOTAL";
                bool isProduct = pType == "PRODUCT";
                bool isCombo = pType == "COMBO_QTY";

                string typeGroupLabel = isOrderTotal
                    ? "Kiểu 1: Tổng tiền đơn"
                    : (isProduct ? "Kiểu 2: Sản phẩm / DM" : "Kiểu 3: Combo / Toàn sàn");
                string campHeader = string.IsNullOrWhiteSpace(pr.campaign_code) ? typeGroupLabel : $"{pr.campaign_code} • {typeGroupLabel}";

                Brush borderColor = isProduct
                    ? new SolidColorBrush(Color.FromRgb(147, 197, 253))
                    : (isCombo ? new SolidColorBrush(Color.FromRgb(252, 165, 165))
                        : (isOrderTotal ? new SolidColorBrush(Color.FromRgb(253, 230, 138)) : MintBorderBrush));
                Brush badgeBg = isProduct
                    ? new SolidColorBrush(Color.FromRgb(219, 234, 254))
                    : (isCombo ? new SolidColorBrush(Color.FromRgb(254, 226, 226))
                        : (isOrderTotal ? new SolidColorBrush(Color.FromRgb(254, 243, 199)) : new SolidColorBrush(Color.FromRgb(220, 252, 231))));
                Brush accentFg = isProduct
                    ? new SolidColorBrush(Color.FromRgb(29, 78, 216))
                    : (isCombo ? RedAccentBrush
                        : (isOrderTotal ? new SolidColorBrush(Color.FromRgb(180, 83, 9)) : GreenDarkBrush));
                string badgeText = isProduct
                    ? (!string.IsNullOrWhiteSpace(pr.target_product_name) ? pr.target_product_name : pr.target_category)
                    : (isCombo ? $"Combo >= {Math.Max(2, pr.min_qty)} SP"
                        : (isOrderTotal ? $"Đơn từ {pr.min_order_value / 1000000:0.#} triệu" : "Toàn sàn"));

                var card = new Border
                {
                    Width = 262,
                    Margin = new Thickness(0, 0, 10, 0),
                    Padding = new Thickness(12, 9, 12, 9),
                    CornerRadius = new CornerRadius(12),
                    Background = pr.promo_code == _selectedVoucherCode ? MintSoftBrush : Brushes.White,
                    BorderBrush = pr.promo_code == _selectedVoucherCode ? GreenBrush : borderColor,
                    BorderThickness = new Thickness(1.5),
                    Cursor = Cursors.Hand
                };

                var stack = new StackPanel();
                stack.Children.Add(new TextBlock
                {
                    Text = campHeader,
                    FontSize = 10,
                    FontWeight = FontWeights.SemiBold,
                    Foreground = new SolidColorBrush(Color.FromRgb(100, 116, 139)),
                    TextTrimming = TextTrimming.CharacterEllipsis,
                    Margin = new Thickness(0, 0, 0, 3)
                });
                var topGrid = new Grid { Margin = new Thickness(0, 0, 0, 4) };
                topGrid.Children.Add(new TextBlock
                {
                    Text = pr.promo_code,
                    FontWeight = FontWeights.Bold,
                    FontSize = 13.5,
                    Foreground = accentFg
                });

                var badgeBorder = new Border
                {
                    HorizontalAlignment = HorizontalAlignment.Right,
                    CornerRadius = new CornerRadius(99),
                    Padding = new Thickness(8, 2, 8, 2),
                    Background = badgeBg
                };
                badgeBorder.Child = new TextBlock
                {
                    Text = badgeText,
                    FontSize = 10,
                    FontWeight = FontWeights.Bold,
                    Foreground = accentFg
                };
                topGrid.Children.Add(badgeBorder);

                stack.Children.Add(topGrid);
                stack.Children.Add(new TextBlock
                {
                    Text = $"Giảm {pr.discount_percent}%",
                    FontWeight = FontWeights.Bold,
                    FontSize = 14,
                    Foreground = RedAccentBrush
                });
                stack.Children.Add(new TextBlock
                {
                    Text = pr.description,
                    FontSize = 11,
                    Foreground = MutedTextBrush,
                    TextTrimming = TextTrimming.CharacterEllipsis,
                    Margin = new Thickness(0, 2, 0, 0)
                });

                card.Child = stack;
                card.MouseLeftButtonDown += (s, e) =>
                {
                    _selectedVoucherCode = pr.promo_code;
                    ShowToast($"🎟️ Đã chọn mã giảm giá {pr.promo_code} (-{pr.discount_percent}%). Mã sẽ tự động áp dụng trong Giỏ hàng!", false, _cachedCart.Count > 0);
                    RenderVoucherStrip();
                    RenderCartAndCheckout();
                };
                VoucherStripPanel.Children.Add(card);
            }
        }

        // ==============================================================================
        // BỘ LỌC NÂNG CAO CHUẨN THƯƠNG MẠI ĐIỆN TỬ (ĐỒNG BỘ 100% VỚI WEB MUA HÀNG)
        // ==============================================================================
        private void BuildCategoryFilterChips()
        {
            CategoryChipsPanel.Children.Clear();

            void AddCatPill(string label, string cat)
            {
                bool isActive = string.Equals(_activeCategory, cat, StringComparison.OrdinalIgnoreCase);
                var btn = new Button
                {
                    Content = label,
                    Margin = new Thickness(0, 0, 8, 6),
                    Padding = new Thickness(13, 6, 13, 6),
                    FontSize = 12,
                    FontWeight = isActive ? FontWeights.Bold : FontWeights.SemiBold,
                    Cursor = Cursors.Hand,
                    Background = isActive ? GreenBrush : Brushes.White,
                    Foreground = isActive ? Brushes.White : DarkTextBrush,
                    BorderBrush = isActive ? GreenBrush : MintBorderBrush,
                    BorderThickness = new Thickness(1)
                };
                var template = new ControlTemplate(typeof(Button));
                var border = new FrameworkElementFactory(typeof(Border));
                border.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
                border.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Button.BorderBrushProperty));
                border.SetValue(Border.BorderThicknessProperty, new Thickness(1));
                border.SetValue(Border.CornerRadiusProperty, new CornerRadius(16));
                border.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
                var cp = new FrameworkElementFactory(typeof(ContentPresenter));
                cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
                cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
                border.AppendChild(cp);
                template.VisualTree = border;
                btn.Template = template;

                btn.Click += (s, e) =>
                {
                    _activeCategory = cat;
                    if (ChkCatPhone != null)
                    {
                        _isUpdatingUi = true;
                        ChkCatPhone.IsChecked = false;
                        ChkCatLaptop.IsChecked = false;
                        ChkCatTablet.IsChecked = false;
                        ChkCatPc.IsChecked = false;
                        ChkCatAcc.IsChecked = false;
                        _isUpdatingUi = false;
                    }
                    BuildCategoryFilterChips();
                    TimKiemSanPham();
                };
                CategoryChipsPanel.Children.Add(btn);
            }

            AddCatPill("Tất cả", "");
            AddCatPill("📱 Smartphone", "Smartphone");
            AddCatPill("💻 Laptop", "Laptop");
            AddCatPill("📲 Tablet", "Tablet");
            AddCatPill("🖥️ Linh kiện PC", "Linh kiện PC");
            AddCatPill("🎧 Phụ kiện", "Phụ kiện");

            if (QuickPresetsPanel != null)
            {
                QuickPresetsPanel.Children.Clear();
                QuickPresetsPanel.Children.Add(new TextBlock
                {
                    Text = "Lọc nhanh phổ biến:",
                    FontSize = 11.5,
                    FontWeight = FontWeights.Bold,
                    Foreground = MutedTextBrush,
                    VerticalAlignment = VerticalAlignment.Center,
                    Margin = new Thickness(0, 0, 8, 4)
                });

                void AddQuickPreset(string label, Action onClick)
                {
                    var b = new Button
                    {
                        Content = label,
                        Margin = new Thickness(0, 0, 7, 4),
                        Padding = new Thickness(11, 4, 11, 4),
                        FontSize = 11.5,
                        FontWeight = FontWeights.SemiBold,
                        Cursor = Cursors.Hand,
                        Background = new SolidColorBrush(Color.FromRgb(248, 250, 252)),
                        Foreground = DarkTextBrush,
                        BorderBrush = new SolidColorBrush(Color.FromRgb(203, 213, 225)),
                        BorderThickness = new Thickness(1)
                    };
                    var tpl = new ControlTemplate(typeof(Button));
                    var bd = new FrameworkElementFactory(typeof(Border));
                    bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
                    bd.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Button.BorderBrushProperty));
                    bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));
                    bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
                    bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
                    var cp2 = new FrameworkElementFactory(typeof(ContentPresenter));
                    cp2.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
                    cp2.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
                    bd.AppendChild(cp2);
                    tpl.VisualTree = bd;
                    b.Template = tpl;
                    b.Click += (s, e) => { onClick(); TimKiemSanPham(); };
                    QuickPresetsPanel.Children.Add(b);
                }

                AddQuickPreset("Dưới 10 triệu", () => { ResetAdvControlsSilent(); CboAdvPriceRange.SelectedIndex = 1; });
                AddQuickPreset("10 – 20 triệu", () => { ResetAdvControlsSilent(); CboAdvPriceRange.SelectedIndex = 2; });
                AddQuickPreset("20 – 30 triệu", () => { ResetAdvControlsSilent(); CboAdvPriceRange.SelectedIndex = 3; });
                AddQuickPreset("Trên 30 triệu", () => { ResetAdvControlsSilent(); CboAdvPriceRange.SelectedIndex = 4; });
                AddQuickPreset("Sẵn kho ≥ 5", () => { ResetAdvControlsSilent(); CboAdvMinStock.SelectedIndex = 2; });
                AddQuickPreset("Smartphone hoặc Laptop", () => { ResetAdvControlsSilent(); ChkCatPhone.IsChecked = true; ChkCatLaptop.IsChecked = true; });
                AddQuickPreset("Laptop dưới 30 triệu", () => { ResetAdvControlsSilent(); ChkCatLaptop.IsChecked = true; CboAdvPriceRange.SelectedIndex = 3; });
            }
        }

        private void ResetAdvControlsSilent()
        {
            _isUpdatingUi = true;
            _activeCategory = "";
            if (TxtSearch != null) TxtSearch.Text = "";
            if (ChkCatPhone != null) ChkCatPhone.IsChecked = false;
            if (ChkCatLaptop != null) ChkCatLaptop.IsChecked = false;
            if (ChkCatTablet != null) ChkCatTablet.IsChecked = false;
            if (ChkCatPc != null) ChkCatPc.IsChecked = false;
            if (ChkCatAcc != null) ChkCatAcc.IsChecked = false;
            if (CboAdvPriceRange != null) CboAdvPriceRange.SelectedIndex = 0;
            if (CboAdvMinStock != null) CboAdvMinStock.SelectedIndex = 0;
            if (CboAdvLogicMode != null) CboAdvLogicMode.SelectedIndex = 0;
            _isUpdatingUi = false;
        }

        private void BtnToggleAdvFilter_Click(object sender, RoutedEventArgs e)
        {
            if (PanelWpfAdvFilter == null) return;
            bool willShow = PanelWpfAdvFilter.Visibility != Visibility.Visible;
            PanelWpfAdvFilter.Visibility = willShow ? Visibility.Visible : Visibility.Collapsed;
            BtnToggleAdvFilter.Style = (Style)FindResource(willShow ? "PrimaryPillButton" : "OutlineButton");
        }

        private void AdvFilterControl_Changed(object sender, RoutedEventArgs e)
        {
            if (_isUpdatingUi) return;
            if (sender is CheckBox && (ChkCatPhone?.IsChecked == true || ChkCatLaptop?.IsChecked == true || ChkCatTablet?.IsChecked == true || ChkCatPc?.IsChecked == true || ChkCatAcc?.IsChecked == true))
            {
                _activeCategory = "";
                BuildCategoryFilterChips();
            }
            TimKiemSanPham();
        }

        private void TxtSearch_TextChanged(object sender, TextChangedEventArgs e) => TimKiemSanPham();
        private void CboSortProducts_SelectionChanged(object sender, SelectionChangedEventArgs e) => TimKiemSanPham();
        private void BtnClearSearch_Click(object sender, RoutedEventArgs e)
        {
            _isUpdatingUi = true;
            TxtSearch.Text = "";
            _activeCategory = "";
            if (ChkCatPhone != null) ChkCatPhone.IsChecked = false;
            if (ChkCatLaptop != null) ChkCatLaptop.IsChecked = false;
            if (ChkCatTablet != null) ChkCatTablet.IsChecked = false;
            if (ChkCatPc != null) ChkCatPc.IsChecked = false;
            if (ChkCatAcc != null) ChkCatAcc.IsChecked = false;
            if (CboAdvPriceRange != null) CboAdvPriceRange.SelectedIndex = 0;
            if (CboAdvMinStock != null) CboAdvMinStock.SelectedIndex = 0;
            if (CboAdvLogicMode != null) CboAdvLogicMode.SelectedIndex = 0;
            _isUpdatingUi = false;
            BuildCategoryFilterChips();
            TimKiemSanPham();
        }

        private void TimKiemSanPham()
        {
            if (ProductCardsGrid == null) return;
            string rawQuery = (TxtSearch.Text ?? "").Trim();
            var list = _cachedProducts.AsEnumerable();

            var multiCats = new List<string>();
            if (ChkCatPhone?.IsChecked == true) multiCats.Add("Smartphone");
            if (ChkCatLaptop?.IsChecked == true) multiCats.Add("Laptop");
            if (ChkCatTablet?.IsChecked == true) multiCats.Add("Tablet");
            if (ChkCatPc?.IsChecked == true) multiCats.Add("Linh kiện PC");
            if (ChkCatAcc?.IsChecked == true) multiCats.Add("Phụ kiện");
            if (multiCats.Count == 0 && !string.IsNullOrEmpty(_activeCategory)) multiCats.Add(_activeCategory);

            int priceIdx = CboAdvPriceRange?.SelectedIndex ?? 0;
            int stockIdx = CboAdvMinStock?.SelectedIndex ?? 0;
            bool isOrLogic = (CboAdvLogicMode?.SelectedIndex ?? 0) == 1;

            int activeCount = (multiCats.Count > 0 ? 1 : 0) + (priceIdx > 0 ? 1 : 0) + (stockIdx > 0 ? 1 : 0);
            if (BtnToggleAdvFilter != null)
            {
                BtnToggleAdvFilter.Content = activeCount > 0 ? $"⚙ Bộ lọc nâng cao ({activeCount})" : "⚙ Bộ lọc nâng cao";
            }

            if (activeCount > 0)
            {
                list = list.Where(p =>
                {
                    var checks = new List<bool>();
                    if (multiCats.Count > 0)
                        checks.Add(multiCats.Any(c => string.Equals(p.category, c, StringComparison.OrdinalIgnoreCase)));
                    if (priceIdx > 0)
                    {
                        bool priceOk = priceIdx switch
                        {
                            1 => p.price <= 10000000,
                            2 => p.price >= 10000000 && p.price <= 20000000,
                            3 => p.price >= 20000000 && p.price <= 30000000,
                            4 => p.price >= 30000000,
                            _ => true
                        };
                        checks.Add(priceOk);
                    }
                    if (stockIdx > 0)
                    {
                        int minS = stockIdx == 1 ? 1 : (stockIdx == 2 ? 5 : 10);
                        checks.Add(p.stock_quantity >= minS);
                    }
                    return isOrLogic ? checks.Any(x => x) : checks.All(x => x);
                });
            }

            if (!string.IsNullOrEmpty(rawQuery))
            {
                var orParts = Regex.Split(rawQuery, @"\s*(?:\|\||OR|HOẶC|HOAC)\s*", RegexOptions.IgnoreCase);
                list = list.Where(p => orParts.Any(orGroup =>
                {
                    var andParts = Regex.Split(orGroup, @"\s*(?:&&?|AND|VÀ|VA)\s*", RegexOptions.IgnoreCase);
                    return andParts.All(cond => EvaluateSingleProductCondition(p, cond));
                }));
            }

            int sortIdx = CboSortProducts?.SelectedIndex ?? 0;
            list = sortIdx switch
            {
                0 => list.OrderByDescending(p => p.sold_count).ThenByDescending(p => p.product_id),
                2 => list.OrderBy(p => p.price),
                3 => list.OrderByDescending(p => p.price),
                4 => list.OrderByDescending(p => p.avg_rating ?? 0),
                _ => list.OrderByDescending(p => p.product_id)
            };

            var filtered = list.ToList();
            TxtProductSectionTitle.Text = $"Danh sách thiết bị ({filtered.Count} sản phẩm)";

            ProductCardsGrid.Children.Clear();
            foreach (var p in filtered)
            {
                ProductCardsGrid.Children.Add(BuildProductCard(p, false));
            }
        }

        private bool EvaluateSingleProductCondition(ProductModel p, string cond)
        {
            cond = (cond ?? "").Trim();
            if (string.IsNullOrEmpty(cond)) return true;

            var m = Regex.Match(cond, @"^(gia|price|ton|stock|sl)\s*(<=|>=|!=|<>|<|>|=)\s*(.+)$", RegexOptions.IgnoreCase);
            if (m.Success)
            {
                string field = m.Groups[1].Value.ToLower();
                string op = m.Groups[2].Value;
                string valStr = m.Groups[3].Value.Trim().ToLower().Replace(".", "").Replace(",", "");
                double mult = 1;
                if (valStr.EndsWith("tr") || valStr.EndsWith("m"))
                {
                    mult = 1000000;
                    valStr = valStr.Replace("tr", "").Replace("m", "").Trim();
                }
                else if (valStr.EndsWith("k"))
                {
                    mult = 1000;
                    valStr = valStr.Replace("k", "").Trim();
                }

                if (double.TryParse(valStr, out double num))
                {
                    double target = num * mult;
                    double actual = (field == "gia" || field == "price") ? p.price : p.stock_quantity;
                    return op switch
                    {
                        "<" => actual < target,
                        ">" => actual > target,
                        "<=" => actual <= target,
                        ">=" => actual >= target,
                        "=" => Math.Abs(actual - target) < 0.01,
                        _ => Math.Abs(actual - target) > 0.01
                    };
                }
            }

            string kw = StripDiacritics(cond);
            return StripDiacritics(p.product_name).Contains(kw)
                || StripDiacritics(p.category).Contains(kw)
                || StripDiacritics(p.brand).Contains(kw)
                || StripDiacritics(p.supplier_name).Contains(kw);
        }

        private static string StripDiacritics(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";
            string norm = text.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(norm.Length);
            foreach (char c in norm)
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                    sb.Append(c);
            }
            return sb.ToString().Normalize(NormalizationForm.FormC).Replace('đ', 'd').Replace('Đ', 'd').ToLowerInvariant();
        }

        private Border BuildProductCard(ProductModel p, bool isWishlistPage)
        {
            bool hasPrice = p.price > 0;
            bool inStock = p.stock_quantity > 0;

            var card = new Border
            {
                HorizontalAlignment = HorizontalAlignment.Stretch,
                Margin = new Thickness(7, 0, 7, 14),
                Background = Brushes.White,
                BorderBrush = MintBorderBrush,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(14),
                Cursor = Cursors.Hand,
                Effect = new DropShadowEffect { BlurRadius = 12, ShadowDepth = 2, Opacity = 0.06, Color = Colors.Black }
            };

            card.MouseEnter += (s, e) => card.BorderBrush = GreenBrush;
            card.MouseLeave += (s, e) => card.BorderBrush = MintBorderBrush;
            card.MouseLeftButtonDown += (s, e) => OpenProductDetail(p);

            var rootStack = new StackPanel();

            // Khu vực ảnh sản phẩm
            var imgContainer = new Border
            {
                Height = 148,
                Background = new SolidColorBrush(Color.FromRgb(249, 252, 250)),
                CornerRadius = new CornerRadius(14, 14, 0, 0),
                Padding = new Thickness(12)
            };

            var imgGrid = new Grid();
            var imgControl = new Image
            {
                Stretch = Stretch.Uniform,
                Source = ImageHelper.GetCategoryFallback(p.category)
            };
            _ = LoadCardImageAsync(imgControl, p.image_url, p.category);
            imgGrid.Children.Add(imgControl);

            if (hasPrice)
            {
                var discBadge = new Border
                {
                    HorizontalAlignment = HorizontalAlignment.Left,
                    VerticalAlignment = VerticalAlignment.Top,
                    Background = RedAccentBrush,
                    CornerRadius = new CornerRadius(6),
                    Padding = new Thickness(6, 2, 6, 2)
                };
                discBadge.Child = new TextBlock { Text = "-15%", Foreground = Brushes.White, FontSize = 10, FontWeight = FontWeights.Bold };
                imgGrid.Children.Add(discBadge);
            }

            var wishBtn = new Button
            {
                Content = p.is_wishlisted ? "❤️" : "🤍",
                HorizontalAlignment = HorizontalAlignment.Right,
                VerticalAlignment = VerticalAlignment.Top,
                Width = 30,
                Height = 30,
                Background = Brushes.White,
                BorderBrush = MintBorderBrush,
                BorderThickness = new Thickness(1),
                Cursor = Cursors.Hand,
                FontSize = 13
            };
            var wishTpl = new ControlTemplate(typeof(Button));
            var wishBorder = new FrameworkElementFactory(typeof(Border));
            wishBorder.SetValue(Border.BackgroundProperty, Brushes.White);
            wishBorder.SetValue(Border.BorderBrushProperty, MintBorderBrush);
            wishBorder.SetValue(Border.BorderThicknessProperty, new Thickness(1));
            wishBorder.SetValue(Border.CornerRadiusProperty, new CornerRadius(15));
            var wishCp = new FrameworkElementFactory(typeof(ContentPresenter));
            wishCp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            wishCp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            wishBorder.AppendChild(wishCp);
            wishTpl.VisualTree = wishBorder;
            wishBtn.Template = wishTpl;
            wishBtn.Click += async (s, e) =>
            {
                e.Handled = true;
                await ToggleWishlistAsync(p.product_id);
            };
            imgGrid.Children.Add(wishBtn);

            imgContainer.Child = imgGrid;
            rootStack.Children.Add(imgContainer);

            // Thân thông tin sản phẩm
            var body = new StackPanel { Margin = new Thickness(12, 10, 12, 12) };

            var catTag = new Border
            {
                HorizontalAlignment = HorizontalAlignment.Left,
                Background = MintSoftBrush,
                CornerRadius = new CornerRadius(6),
                Padding = new Thickness(7, 2, 7, 2),
                Margin = new Thickness(0, 0, 0, 5)
            };
            catTag.Child = new TextBlock { Text = p.category, FontSize = 10.5, FontWeight = FontWeights.SemiBold, Foreground = GreenDarkBrush };
            body.Children.Add(catTag);

            body.Children.Add(new TextBlock
            {
                Text = p.product_name,
                FontWeight = FontWeights.Bold,
                FontSize = 13.5,
                Foreground = DarkTextBrush,
                Height = 38,
                TextWrapping = TextWrapping.Wrap,
                TextTrimming = TextTrimming.CharacterEllipsis,
                Margin = new Thickness(0, 0, 0, 4)
            });

            body.Children.Add(new TextBlock
            {
                Text = $"{(p.avg_rating.HasValue ? $"★ {p.avg_rating.Value:0.0}" : "Chưa đánh giá")} • Đã bán {p.sold_count} • {(inStock ? $"Còn {p.stock_quantity} máy" : "Sắp mở bán")}",
                FontSize = 11.5,
                Foreground = inStock ? MutedTextBrush : new SolidColorBrush(Color.FromRgb(217, 119, 6)),
                Margin = new Thickness(0, 0, 0, 6)
            });

            var priceStack = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 10) };
            priceStack.Children.Add(new TextBlock
            {
                Text = hasPrice ? Vnd(p.price) : "Chờ định giá",
                FontWeight = FontWeights.Bold,
                FontSize = 15.5,
                Foreground = hasPrice ? RedAccentBrush : MutedTextBrush
            });
            if (hasPrice)
            {
                priceStack.Children.Add(new TextBlock
                {
                    Text = Vnd(Math.Round(p.price * 1.15)),
                    FontSize = 11,
                    Foreground = MutedTextBrush,
                    TextDecorations = TextDecorations.Strikethrough,
                    VerticalAlignment = VerticalAlignment.Bottom,
                    Margin = new Thickness(6, 0, 0, 2)
                });
            }
            body.Children.Add(priceStack);

            // Hàng nút kiểu Shopee: + Thêm giỏ & Mua ngay (click ảnh/tên thẻ để xem Chi tiết)
            var btnGrid = new Grid();
            btnGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.1, GridUnitType.Star) });
            btnGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            btnGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            var btnAdd = new Button
            {
                Content = hasPrice && inStock ? "+ Thêm giỏ" : "Chưa bán",
                Style = (Style)FindResource("OutlineButton"),
                Padding = new Thickness(6, 6, 6, 6),
                FontSize = 11.5,
                IsEnabled = hasPrice && inStock
            };
            btnAdd.Click += async (s, e) =>
            {
                e.Handled = true;
                await ThemVaoGioHangAsync(p.product_id, 1, false);
            };
            Grid.SetColumn(btnAdd, 0);

            var btnBuyNow = new Button
            {
                Content = hasPrice && inStock ? "⚡ Mua ngay" : "Hết hàng",
                Style = (Style)FindResource("AccentButton"),
                Padding = new Thickness(6, 6, 6, 6),
                FontSize = 11.5,
                IsEnabled = hasPrice && inStock
            };
            btnBuyNow.Click += async (s, e) =>
            {
                e.Handled = true;
                await ThemVaoGioHangAsync(p.product_id, 1, true);
            };
            Grid.SetColumn(btnBuyNow, 2);

            btnGrid.Children.Add(btnAdd);
            btnGrid.Children.Add(btnBuyNow);
            body.Children.Add(btnGrid);

            rootStack.Children.Add(body);
            card.Child = rootStack;
            return card;
        }

        private static async Task LoadCardImageAsync(Image imgControl, string url, string category)
        {
            var src = await ImageHelper.LoadImageAsync(url, category);
            await imgControl.Dispatcher.InvokeAsync(() => imgControl.Source = src);
        }

        // ==============================================================================
        // CHI TIẾT SẢN PHẨM & ĐÁNH GIÁ
        // ==============================================================================
        private async void OpenProductDetail(ProductModel p)
        {
            _detailProduct = p;
            _detailQty = 1;
            TxtDetailQty.Text = "1";

            TxtDetailCategory.Text = p.category;
            TxtDetailSku.Text = $"Mã: #DMV-{p.product_id:D3} • {p.supplier_name}";
            TxtDetailName.Text = p.product_name;
            TxtDetailRating.Text = p.avg_rating.HasValue ? $"★ {p.avg_rating.Value:0.0} ({p.review_count} đánh giá)" : "Chưa có đánh giá";
            TxtDetailSold.Text = $" • Đã bán {p.sold_count}";
            TxtDetailWarranty.Text = $"✓ Bảo hành {p.warranty_months} tháng";

            bool hasPrice = p.price > 0;
            bool inStock = p.stock_quantity > 0;
            TxtDetailStock.Text = inStock ? $" • Còn {p.stock_quantity} sản phẩm sẵn sàng giao" : " • Tạm hết hàng";
            TxtDetailStock.Foreground = inStock ? GreenBrush : RedAccentBrush;

            TxtDetailPrice.Text = hasPrice ? Vnd(p.price) : "Chờ nhập kho định giá";
            TxtDetailOldPrice.Text = hasPrice ? Vnd(Math.Round(p.price * 1.15)) : "";
            BadgeDetailDisc.Visibility = hasPrice ? Visibility.Visible : Visibility.Collapsed;
            TxtDetailDesc.Text = p.description;

            BtnDetailAddCart.IsEnabled = hasPrice && inStock;
            BtnDetailBuyNow.IsEnabled = hasPrice && inStock;
            BtnDetailWishlist.Content = p.is_wishlisted ? "❤️ Đã yêu thích" : "🤍 Yêu thích";

            RenderDetailReviews(p.product_id);
            SwitchView("Detail");

            ImgDetailProduct.Source = ImageHelper.GetCategoryFallback(p.category);
            var imgSrc = await ImageHelper.LoadImageAsync(p.image_url, p.category);
            ImgDetailProduct.Source = imgSrc;
        }

        private void RenderDetailReviews(int productId)
        {
            DetailReviewsPanel.Children.Clear();
            var list = _cachedReviews.Where(r => r.product_id == productId).ToList();
            if (list.Count == 0)
            {
                DetailReviewsPanel.Children.Add(new TextBlock
                {
                    Text = "Chưa có nhận xét nào cho sản phẩm này. Hãy là người đầu tiên đánh giá!",
                    Foreground = MutedTextBrush,
                    FontSize = 13
                });
                return;
            }

            foreach (var r in list)
            {
                var box = new Border
                {
                    Background = new SolidColorBrush(Color.FromRgb(248, 250, 252)),
                    BorderBrush = MintBorderBrush,
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(10),
                    Padding = new Thickness(14, 10, 14, 10),
                    Margin = new Thickness(0, 0, 0, 8)
                };
                var sp = new StackPanel();
                var top = new Grid { Margin = new Thickness(0, 0, 0, 4) };
                top.Children.Add(new TextBlock { Text = r.customer_name, FontWeight = FontWeights.Bold, FontSize = 13, Foreground = DarkTextBrush });
                top.Children.Add(new TextBlock
                {
                    Text = new string('★', Math.Max(1, r.rating)) + "  •  " + r.created_at,
                    HorizontalAlignment = HorizontalAlignment.Right,
                    Foreground = new SolidColorBrush(Color.FromRgb(217, 119, 6)),
                    FontSize = 12,
                    FontWeight = FontWeights.SemiBold
                });
                sp.Children.Add(top);
                sp.Children.Add(new TextBlock { Text = r.comment, TextWrapping = TextWrapping.Wrap, Foreground = new SolidColorBrush(Color.FromRgb(51, 65, 85)), FontSize = 13 });
                box.Child = sp;
                DetailReviewsPanel.Children.Add(box);
            }
        }

        private void CommitDetailQtyInput()
        {
            if (TxtDetailQty == null) return;
            int maxStock = _detailProduct != null && _detailProduct.stock_quantity > 0 ? _detailProduct.stock_quantity : 99;
            if (!int.TryParse((TxtDetailQty.Text ?? "").Trim(), out int parsed) || parsed < 1)
            {
                _detailQty = 1;
                ShowToast("Số lượng tối thiểu là 1 sản phẩm.", true);
            }
            else if (parsed > maxStock)
            {
                _detailQty = maxStock;
                ShowToast($"Kho chỉ còn tối đa {maxStock} sản phẩm!", true);
            }
            else
            {
                _detailQty = parsed;
            }
            TxtDetailQty.Text = _detailQty.ToString();
        }

        private void TxtDetailQty_Commit(object sender, RoutedEventArgs e) => CommitDetailQtyInput();

        private void TxtDetailQty_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Enter) { CommitDetailQtyInput(); Keyboard.ClearFocus(); }
        }

        private void BtnDetailQtyMinus_Click(object sender, RoutedEventArgs e)
        {
            CommitDetailQtyInput();
            if (_detailQty > 1) _detailQty--;
            TxtDetailQty.Text = _detailQty.ToString();
        }

        private void BtnDetailQtyPlus_Click(object sender, RoutedEventArgs e)
        {
            CommitDetailQtyInput();
            if (_detailProduct != null && _detailQty < _detailProduct.stock_quantity) _detailQty++;
            TxtDetailQty.Text = _detailQty.ToString();
        }

        private async void BtnDetailAddCart_Click(object sender, RoutedEventArgs e)
        {
            CommitDetailQtyInput();
            if (_detailProduct != null) await ThemVaoGioHangAsync(_detailProduct.product_id, _detailQty, false);
        }

        private async void BtnDetailBuyNow_Click(object sender, RoutedEventArgs e)
        {
            if (_detailProduct != null) await ThemVaoGioHangAsync(_detailProduct.product_id, _detailQty, true);
        }

        private async void BtnDetailWishlist_Click(object sender, RoutedEventArgs e)
        {
            if (_detailProduct == null) return;
            await ToggleWishlistAsync(_detailProduct.product_id);
            _detailProduct.is_wishlisted = !_detailProduct.is_wishlisted;
            BtnDetailWishlist.Content = _detailProduct.is_wishlisted ? "❤️ Đã yêu thích" : "🤍 Yêu thích";
        }

        private async void BtnSendReview_Click(object sender, RoutedEventArgs e)
        {
            if (_detailProduct == null) return;
            string comment = TxtReviewComment.Text.Trim();
            if (string.IsNullOrEmpty(comment))
            {
                ShowToast("Vui lòng nhập nội dung nhận xét sản phẩm.", true);
                return;
            }

            int stars = 5 - Math.Max(0, CboReviewStars.SelectedIndex);
            var payload = new
            {
                product_id = _detailProduct.product_id,
                user_id = _currentUser?.user_id ?? 0,
                customer_name = _currentUser?.full_name ?? "Khách mua hàng",
                rating = stars,
                comment
            };
            var res = await _http.PostAsync("/api/app/reviews", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string revJson = await res.Content.ReadAsStringAsync();
            if (res.IsSuccessStatusCode)
            {
                TxtReviewComment.Text = "";
                ShowToast("⭐ Cảm ơn bạn đã gửi đánh giá sản phẩm!");
                await LoadAppDataAsync(false);
            }
            else
            {
                string errMsg = "Không thể gửi đánh giá sản phẩm.";
                try
                {
                    using var doc = JsonDocument.Parse(revJson);
                    if (doc.RootElement.TryGetProperty("message", out var m)) errMsg = m.GetString() ?? errMsg;
                }
                catch { }
                ShowToast(errMsg, true);
                if (res.StatusCode == HttpStatusCode.Unauthorized) OpenAuthDialog(false);
            }
        }

        // ==============================================================================
        // YÊU THÍCH (WISHLIST)
        // ==============================================================================
        private async Task ToggleWishlistAsync(int productId)
        {
            if (_currentUser == null)
            {
                OpenAuthDialog(false);
                return;
            }
            var payload = new { user_id = _currentUser.user_id, product_id = productId };
            var res = await _http.PostAsync("/api/app/wishlist/toggle", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.GetProperty("success").GetBoolean())
            {
                ShowToast(doc.RootElement.GetProperty("message").GetString());
                await LoadAppDataAsync();
            }
        }

        private void RenderWishlistCards()
        {
            WishlistCardsGrid.Children.Clear();
            var favs = _cachedProducts.Where(p => p.is_wishlisted).ToList();
            WishlistEmptyBox.Visibility = favs.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            foreach (var p in favs)
            {
                WishlistCardsGrid.Children.Add(BuildProductCard(p, true));
            }
        }

        // ==============================================================================
        // GIỎ HÀNG & THANH TOÁN SHOPEE-STYLE (CHỌN TỪNG MÓN / TÁCH ĐƠN / VỀ TRANG MUA SẮM)
        // ==============================================================================
        private async Task ThemVaoGioHangAsync(int productId, int quantity, bool goToCart)
        {
            var prod = _cachedProducts.FirstOrDefault(p => p.product_id == productId);
            if (prod == null || prod.price <= 0 || prod.stock_quantity <= 0)
            {
                ShowToast("Sản phẩm hiện chưa mở bán hoặc đã hết hàng!", true);
                return;
            }

            // HỖ TRỢ ĐẶT HÀNG KHÔNG CẦN ĐĂNG NHẬP (GUEST CART CỤC BỘ)
            if (_currentUser == null)
            {
                var existing = _guestCart.FirstOrDefault(g => g.product_id == productId);
                int newQty = (existing?.quantity ?? 0) + quantity;
                if (newQty > prod.stock_quantity)
                {
                    ShowToast($"Số lượng vượt quá tồn kho (chỉ còn {prod.stock_quantity} máy)!", true);
                    return;
                }

                int addedCartId;
                if (existing != null)
                {
                    existing.quantity = newQty;
                    addedCartId = existing.cart_id;
                }
                else
                {
                    addedCartId = _nextGuestCartId--;
                    _guestCart.Add(new CartItemModel
                    {
                        cart_id = addedCartId,
                        product_id = prod.product_id,
                        product_name = prod.product_name,
                        category = prod.category,
                        price = prod.price,
                        stock_quantity = prod.stock_quantity,
                        image_url = prod.image_url,
                        quantity = quantity
                    });
                }

                _cachedCart = _guestCart.ToList();
                BtnNavCart.Content = $"🛒 Giỏ hàng ({_cachedCart.Sum(c => c.quantity)})";

                if (goToCart)
                {
                    _uncheckedCartIds.Clear();
                    _selectedCartIds.Clear();
                    foreach (var item in _cachedCart)
                    {
                        if (item.cart_id == addedCartId) _selectedCartIds.Add(item.cart_id);
                        else _uncheckedCartIds.Add(item.cart_id);
                    }
                    RenderCartAndCheckout();
                    SwitchView("Cart");
                }
                else
                {
                    _uncheckedCartIds.Remove(addedCartId);
                    _selectedCartIds.Add(addedCartId);
                    RenderCartAndCheckout();
                    ShowToast($"🛒 Đã thêm \"{prod.product_name}\" (x{quantity}) vào giỏ hàng! (Đặt hàng không cần đăng nhập)", false, true, 4200);
                }
                return;
            }

            var payload = new { user_id = _currentUser.user_id, product_id = productId, quantity };
            var res = await _http.PostAsync("/api/app/cart", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            string msg = doc.RootElement.GetProperty("message").GetString();

            int srvCartId = 0;
            if (ok && doc.RootElement.TryGetProperty("data", out var dataEl) && dataEl.ValueKind == JsonValueKind.Object && dataEl.TryGetProperty("cart_id", out var cidEl))
            {
                srvCartId = cidEl.GetInt32();
            }

            await LoadAppDataAsync();

            if (ok && srvCartId > 0)
            {
                if (goToCart)
                {
                    _uncheckedCartIds.Clear();
                    _selectedCartIds.Clear();
                    foreach (var item in _cachedCart)
                    {
                        if (item.cart_id == srvCartId) _selectedCartIds.Add(item.cart_id);
                        else _uncheckedCartIds.Add(item.cart_id);
                    }
                    RenderCartAndCheckout();
                }
                else
                {
                    _uncheckedCartIds.Remove(srvCartId);
                    _selectedCartIds.Add(srvCartId);
                    RenderCartAndCheckout();
                }
            }

            if (ok && goToCart)
            {
                SwitchView("Cart");
            }
            else
            {
                ShowToast(ok ? $"🛒 Đã thêm \"{prod.product_name}\" (x{quantity}) vào giỏ hàng!" : msg, !ok, ok, 4200);
            }
        }

        private void SyncCartSelectionSets()
        {
            var validIds = new HashSet<int>(_cachedCart.Select(c => c.cart_id));
            _selectedCartIds.RemoveWhere(id => !validIds.Contains(id));
            _uncheckedCartIds.RemoveWhere(id => !validIds.Contains(id));
            foreach (var c in _cachedCart)
            {
                if (!_uncheckedCartIds.Contains(c.cart_id))
                {
                    _selectedCartIds.Add(c.cart_id);
                }
            }
        }

        private void RenderCartAndCheckout()
        {
            SyncCartSelectionSets();

            CartItemsPanel.Children.Clear();
            TxtCartHeader.Text = $"🛒 Giỏ Hàng Của Bạn ({_cachedCart.Count} sản phẩm)";
            CartEmptyPanel.Visibility = _cachedCart.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            CartSelectBar.Visibility = _cachedCart.Count > 0 ? Visibility.Visible : Visibility.Collapsed;

            foreach (var c in _cachedCart)
            {
                bool isChecked = _selectedCartIds.Contains(c.cart_id);
                var row = new Border
                {
                    Tag = c.cart_id,
                    Background = isChecked ? MintSoftBrush : new SolidColorBrush(Color.FromRgb(248, 250, 252)),
                    BorderBrush = isChecked ? GreenBrush : MintBorderBrush,
                    BorderThickness = new Thickness(isChecked ? 1.5 : 1),
                    CornerRadius = new CornerRadius(12),
                    Padding = new Thickness(12),
                    Margin = new Thickness(0, 0, 0, 10)
                };

                var grid = new Grid();
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(34) });
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(68) });
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(120) });
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var chk = new CheckBox
                {
                    Tag = c.cart_id,
                    IsChecked = isChecked,
                    VerticalAlignment = VerticalAlignment.Center,
                    HorizontalAlignment = HorizontalAlignment.Center,
                    Cursor = Cursors.Hand,
                    ToolTip = "Tích chọn để thanh toán sản phẩm này (có thể tách đơn nhiều lần)"
                };
                chk.Checked += (s, e) =>
                {
                    if (_isUpdatingUi) return;
                    _uncheckedCartIds.Remove(c.cart_id);
                    _selectedCartIds.Add(c.cart_id);
                    row.Background = MintSoftBrush;
                    row.BorderBrush = GreenBrush;
                    row.BorderThickness = new Thickness(1.5);
                    UpdateCartSelectionAndTotals();
                };
                chk.Unchecked += (s, e) =>
                {
                    if (_isUpdatingUi) return;
                    _selectedCartIds.Remove(c.cart_id);
                    _uncheckedCartIds.Add(c.cart_id);
                    row.Background = new SolidColorBrush(Color.FromRgb(248, 250, 252));
                    row.BorderBrush = MintBorderBrush;
                    row.BorderThickness = new Thickness(1);
                    UpdateCartSelectionAndTotals();
                };
                Grid.SetColumn(chk, 0);

                var imgBox = new Border
                {
                    Width = 58,
                    Height = 58,
                    Background = Brushes.White,
                    CornerRadius = new CornerRadius(8),
                    Padding = new Thickness(4)
                };
                var img = new Image { Stretch = Stretch.Uniform, Source = ImageHelper.GetCategoryFallback(c.category) };
                _ = LoadCardImageAsync(img, c.image_url, c.category);
                imgBox.Child = img;
                Grid.SetColumn(imgBox, 1);

                var info = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(8, 0, 8, 0) };
                info.Children.Add(new TextBlock { Text = c.product_name, FontWeight = FontWeights.Bold, FontSize = 13.5, Foreground = DarkTextBrush, TextTrimming = TextTrimming.CharacterEllipsis });
                info.Children.Add(new TextBlock { Text = $"Đơn giá: {Vnd(c.price)} • Kho còn: {c.stock_quantity}", FontSize = 12, Foreground = MutedTextBrush, Margin = new Thickness(0, 2, 0, 0) });
                Grid.SetColumn(info, 2);

                var qtyBox = new Border
                {
                    BorderBrush = new SolidColorBrush(Color.FromRgb(203, 213, 225)),
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(8),
                    Background = Brushes.White,
                    VerticalAlignment = VerticalAlignment.Center,
                    Margin = new Thickness(8, 0, 8, 0)
                };
                var qtyStack = new StackPanel { Orientation = Orientation.Horizontal };
                var btnMinus = new Button { Content = "−", Width = 28, Height = 28, Background = Brushes.Transparent, BorderThickness = new Thickness(0), FontWeight = FontWeights.Bold, Cursor = Cursors.Hand };
                btnMinus.Click += async (s, e) => await CapNhatSoLuongGioHangAsync(c.cart_id, c.quantity - 1);
                var txtQty = new TextBox
                {
                    Text = c.quantity.ToString(),
                    Width = 42,
                    Height = 28,
                    BorderThickness = new Thickness(0),
                    TextAlignment = TextAlignment.Center,
                    VerticalContentAlignment = VerticalAlignment.Center,
                    FontWeight = FontWeights.Bold,
                    ToolTip = "Nhập trực tiếp số lượng cần mua rồi nhấn Enter"
                };
                async Task CommitCartQtyAsync()
                {
                    if (!int.TryParse((txtQty.Text ?? "").Trim(), out int val) || val < 1)
                    {
                        ShowToast("Số lượng tối thiểu là 1 sản phẩm.", true);
                        txtQty.Text = c.quantity.ToString();
                        return;
                    }
                    if (val > c.stock_quantity)
                    {
                        ShowToast($"Kho chỉ còn {c.stock_quantity} sản phẩm \"{c.product_name}\"!", true);
                        val = c.stock_quantity;
                    }
                    if (val != c.quantity) await CapNhatSoLuongGioHangAsync(c.cart_id, val);
                    else txtQty.Text = val.ToString();
                }
                txtQty.LostFocus += async (s, e) => await CommitCartQtyAsync();
                txtQty.KeyDown += async (s, e) => { if (e.Key == Key.Enter) { await CommitCartQtyAsync(); Keyboard.ClearFocus(); } };
                var btnPlus = new Button { Content = "+", Width = 28, Height = 28, Background = Brushes.Transparent, BorderThickness = new Thickness(0), FontWeight = FontWeights.Bold, Cursor = Cursors.Hand };
                btnPlus.Click += async (s, e) => await CapNhatSoLuongGioHangAsync(c.cart_id, c.quantity + 1);
                qtyStack.Children.Add(btnMinus);
                qtyStack.Children.Add(txtQty);
                qtyStack.Children.Add(btnPlus);
                qtyBox.Child = qtyStack;
                Grid.SetColumn(qtyBox, 3);

                var lblSub = new TextBlock
                {
                    Text = Vnd(c.price * c.quantity),
                    FontWeight = FontWeights.Bold,
                    FontSize = 13.5,
                    Foreground = RedAccentBrush,
                    VerticalAlignment = VerticalAlignment.Center,
                    HorizontalAlignment = HorizontalAlignment.Right,
                    Margin = new Thickness(6, 0, 12, 0)
                };
                Grid.SetColumn(lblSub, 4);

                var btnDel = new Button
                {
                    Content = "✕",
                    Width = 30,
                    Height = 30,
                    Background = new SolidColorBrush(Color.FromRgb(254, 226, 226)),
                    Foreground = RedAccentBrush,
                    BorderThickness = new Thickness(0),
                    FontWeight = FontWeights.Bold,
                    Cursor = Cursors.Hand,
                    VerticalAlignment = VerticalAlignment.Center
                };
                btnDel.Click += async (s, e) => await XoaMonKhoiGioHangAsync(c.cart_id);
                Grid.SetColumn(btnDel, 5);

                grid.Children.Add(chk);
                grid.Children.Add(imgBox);
                grid.Children.Add(info);
                grid.Children.Add(qtyBox);
                grid.Children.Add(lblSub);
                grid.Children.Add(btnDel);

                row.Child = grid;
                CartItemsPanel.Children.Add(row);
            }

            // Thông tin người nhận & Địa chỉ giao hàng (Hỗ trợ cả khách đặt nhanh không cần đăng nhập)
            if (_currentUser != null)
            {
                TxtCheckoutGuestBadge.Text = $"Thành viên: {_currentUser.full_name}";
                if (string.IsNullOrWhiteSpace(TxtGuestName.Text)) TxtGuestName.Text = _currentUser.full_name;
                if (string.IsNullOrWhiteSpace(TxtGuestPhone.Text)) TxtGuestPhone.Text = _currentUser.phone;
                LblSavedAddr.Visibility = _cachedAddresses.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
                CboCheckoutAddress.Visibility = _cachedAddresses.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            }
            else
            {
                TxtCheckoutGuestBadge.Text = "Đặt nhanh không cần đăng nhập";
                LblSavedAddr.Visibility = Visibility.Collapsed;
                CboCheckoutAddress.Visibility = Visibility.Collapsed;
            }

            if (!CboCheckoutAddress.IsDropDownOpen && _currentUser != null)
            {
                var addrLabels = _cachedAddresses.Select(a => $"[{a.label}] {a.recipient_name} ({a.phone}) - {a.shipping_address}").ToList();
                bool addrChanged = addrLabels.Count != CboCheckoutAddress.Items.Count
                    || addrLabels.Where((t, idx) => !Equals(CboCheckoutAddress.Items[idx]?.ToString(), t)).Any();
                if (addrChanged)
                {
                    string prevAddr = CboCheckoutAddress.SelectedItem?.ToString();
                    CboCheckoutAddress.Items.Clear();
                    foreach (var lbl in addrLabels) CboCheckoutAddress.Items.Add(lbl);
                    if (CboCheckoutAddress.Items.Count > 0)
                    {
                        int idx = prevAddr != null ? CboCheckoutAddress.Items.IndexOf(prevAddr) : 0;
                        CboCheckoutAddress.SelectedIndex = idx >= 0 ? idx : 0;
                    }
                }
            }

            UpdateCartSelectionAndTotals();
        }

        private void UpdateCartSelectionAndTotals()
        {
            var selectedItems = _cachedCart.Where(i => _selectedCartIds.Contains(i.cart_id)).ToList();

            _isUpdatingUi = true;
            try
            {
                if (ChkCartSelectAll != null)
                {
                    ChkCartSelectAll.IsChecked = _cachedCart.Count > 0 && selectedItems.Count == _cachedCart.Count;
                    ChkCartSelectAll.Content = $"Chọn tất cả ({selectedItems.Count}/{_cachedCart.Count} sản phẩm)";
                }
            }
            finally
            {
                _isUpdatingUi = false;
            }

            if (BtnRemoveSelectedCart != null)
            {
                BtnRemoveSelectedCart.IsEnabled = selectedItems.Count > 0;
            }
            if (TxtCartSelectedCount != null)
            {
                TxtCartSelectedCount.Text = $"{selectedItems.Count}/{_cachedCart.Count} món";
            }

            RefreshVoucherDropdownAndChips(selectedItems);
            RecalculateCartSummary();
        }

        private void RefreshVoucherDropdownAndChips(List<CartItemModel> selectedItems)
        {
            if (!string.IsNullOrEmpty(_selectedVoucherCode) && !_cachedPromos.Any(p => p.promo_code == _selectedVoucherCode))
            {
                _selectedVoucherCode = "";
            }

            int eligibleCnt = _cachedPromos.Count(p => TinhTienGiamVoucher(p, selectedItems).ok);
            var activePr = string.IsNullOrEmpty(_selectedVoucherCode) ? null : _cachedPromos.FirstOrDefault(p => p.promo_code == _selectedVoucherCode);
            var ev = TinhTienGiamVoucher(activePr, selectedItems);

            if (TxtSelectedVoucherBar != null)
            {
                if (activePr != null && ev.ok)
                    TxtSelectedVoucherBar.Text = $"🎟️ {activePr.promo_code} (-{activePr.discount_percent}%) • Giảm {Vnd(ev.discount)}";
                else if (activePr != null)
                    TxtSelectedVoucherBar.Text = $"🎟️ {activePr.promo_code} (Chưa đủ điều kiện)";
                else
                    TxtSelectedVoucherBar.Text = eligibleCnt > 0 ? $"🎟️ Có {eligibleCnt} mã Voucher đủ điều kiện" : "🎟️ Chọn hoặc nhập mã Voucher";
            }
            if (BtnClearVoucher != null)
            {
                BtnClearVoucher.Visibility = string.IsNullOrEmpty(_selectedVoucherCode) ? Visibility.Collapsed : Visibility.Visible;
            }
            if (OverlayVoucherPicker != null && OverlayVoucherPicker.Visibility == Visibility.Visible)
            {
                RenderWpfVoucherPickerContent();
            }
        }

        private void BtnOpenVoucherPicker_Click(object sender, MouseButtonEventArgs e)
        {
            _vpCampaignFilter = "ALL";
            _vpTypeFilter = "ALL";
            if (TxtWpfManualVoucher != null) TxtWpfManualVoucher.Text = "";
            RenderWpfVoucherPickerContent();
            if (OverlayVoucherPicker != null) OverlayVoucherPicker.Visibility = Visibility.Visible;
        }

        private void BtnCloseVoucherPicker_Click(object sender, RoutedEventArgs e)
        {
            if (OverlayVoucherPicker != null) OverlayVoucherPicker.Visibility = Visibility.Collapsed;
        }

        private void BtnClearAndCloseVoucherPicker_Click(object sender, RoutedEventArgs e)
        {
            _selectedVoucherCode = "";
            UpdateCartSelectionAndTotals();
            if (OverlayVoucherPicker != null) OverlayVoucherPicker.Visibility = Visibility.Collapsed;
        }

        private void BtnApplyManualVoucher_Click(object sender, RoutedEventArgs e)
        {
            string code = (TxtWpfManualVoucher?.Text ?? "").Trim().ToUpperInvariant();
            if (string.IsNullOrEmpty(code)) return;
            var found = _cachedPromos.FirstOrDefault(p => string.Equals(p.promo_code, code, StringComparison.OrdinalIgnoreCase));
            if (found == null)
            {
                ShowToast($"Không tìm thấy mã Voucher \"{code}\"!", true);
                return;
            }
            var selectedItems = _cachedCart.Where(i => _selectedCartIds.Contains(i.cart_id)).ToList();
            var ev = TinhTienGiamVoucher(found, selectedItems);
            if (!ev.ok)
            {
                ShowToast(ev.hint, true);
                return;
            }
            _selectedVoucherCode = found.promo_code;
            UpdateCartSelectionAndTotals();
            RenderWpfVoucherPickerContent();
        }

        private void RenderWpfVoucherPickerContent()
        {
            var selectedItems = _cachedCart.Where(i => _selectedCartIds.Contains(i.cart_id)).ToList();

            void AddSmallPill(WrapPanel panel, string text, bool active, Action onClick)
            {
                var btn = new Button
                {
                    Content = text,
                    Margin = new Thickness(0, 0, 6, 4),
                    Padding = new Thickness(10, 4, 10, 4),
                    FontSize = 11,
                    FontWeight = active ? FontWeights.Bold : FontWeights.SemiBold,
                    Cursor = Cursors.Hand,
                    Background = active ? GreenDarkBrush : new SolidColorBrush(Color.FromRgb(241, 245, 249)),
                    Foreground = active ? Brushes.White : DarkTextBrush,
                    BorderBrush = active ? GreenDarkBrush : MintBorderBrush,
                    BorderThickness = new Thickness(1)
                };
                var tpl = new ControlTemplate(typeof(Button));
                var bd = new FrameworkElementFactory(typeof(Border));
                bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
                bd.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Button.BorderBrushProperty));
                bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));
                bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(12));
                bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
                var cp2 = new FrameworkElementFactory(typeof(ContentPresenter));
                cp2.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
                cp2.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
                bd.AppendChild(cp2);
                tpl.VisualTree = bd;
                btn.Template = tpl;
                btn.Click += (s, e) => { onClick(); RenderWpfVoucherPickerContent(); };
                panel.Children.Add(btn);
            }

            if (WpfVpCampaignTabs != null)
            {
                WpfVpCampaignTabs.Children.Clear();
                AddSmallPill(WpfVpCampaignTabs, $"Tất cả CTKM ({_cachedPromos.Count})", _vpCampaignFilter == "ALL", () => _vpCampaignFilter = "ALL");
                foreach (var cp in _cachedCampaigns)
                {
                    int cnt = _cachedPromos.Count(p => p.campaign_id == cp.campaign_id);
                    string cid = cp.campaign_id.ToString();
                    AddSmallPill(WpfVpCampaignTabs, $"{cp.campaign_code} ({cnt})", _vpCampaignFilter == cid, () => _vpCampaignFilter = cid);
                }
            }

            if (WpfVpTypeTabs != null)
            {
                WpfVpTypeTabs.Children.Clear();
                AddSmallPill(WpfVpTypeTabs, "Tất cả kiểu", _vpTypeFilter == "ALL", () => _vpTypeFilter = "ALL");
                AddSmallPill(WpfVpTypeTabs, "Theo Tổng tiền đơn", _vpTypeFilter == "ORDER_TOTAL", () => _vpTypeFilter = "ORDER_TOTAL");
                AddSmallPill(WpfVpTypeTabs, "Theo Sản phẩm / DM", _vpTypeFilter == "PRODUCT", () => _vpTypeFilter = "PRODUCT");
                AddSmallPill(WpfVpTypeTabs, "Combo & Toàn sàn", _vpTypeFilter == "COMBO", () => _vpTypeFilter = "COMBO");
            }

            var evaluated = _cachedPromos.Where(pr =>
            {
                if (_vpCampaignFilter != "ALL" && pr.campaign_id.ToString() != _vpCampaignFilter) return false;
                string pt = GetNormalizedPromoType(pr);
                if (_vpTypeFilter == "ORDER_TOTAL" && pt != "ORDER_TOTAL") return false;
                if (_vpTypeFilter == "PRODUCT" && pt != "PRODUCT") return false;
                if (_vpTypeFilter == "COMBO" && pt != "COMBO_QTY" && pt != "NO_CONDITION") return false;
                return true;
            }).Select(pr => (pr, ev: TinhTienGiamVoucher(pr, selectedItems)))
              .OrderByDescending(x => x.ev.ok)
              .ThenByDescending(x => x.ev.discount)
              .ThenByDescending(x => x.pr.discount_percent)
              .ToList();

            string bestCode = evaluated.FirstOrDefault(x => x.ev.ok && x.ev.discount > 0).pr?.promo_code ?? "";

            if (WpfVpVoucherList != null)
            {
                WpfVpVoucherList.Children.Clear();
                foreach (var (pr, ev) in evaluated)
                {
                    bool isSel = pr.promo_code == _selectedVoucherCode;
                    bool isBest = pr.promo_code == bestCode;
                    var card = new Border
                    {
                        Background = isSel ? MintSoftBrush : (ev.ok ? Brushes.White : new SolidColorBrush(Color.FromRgb(248, 250, 252))),
                        BorderBrush = isSel ? GreenDarkBrush : (ev.ok ? MintBorderBrush : new SolidColorBrush(Color.FromRgb(226, 232, 240))),
                        BorderThickness = new Thickness(isSel ? 1.8 : 1),
                        CornerRadius = new CornerRadius(10),
                        Padding = new Thickness(10, 8, 10, 8),
                        Margin = new Thickness(0, 0, 0, 7),
                        Opacity = ev.ok ? 1.0 : 0.58,
                        Cursor = ev.ok ? Cursors.Hand : Cursors.No
                    };
                    var g = new Grid();
                    g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(70) });
                    g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                    var left = new Border
                    {
                        Background = ev.ok ? GreenDarkBrush : Brushes.Gray,
                        CornerRadius = new CornerRadius(8),
                        Padding = new Thickness(4, 8, 4, 8),
                        Margin = new Thickness(0, 0, 10, 0)
                    };
                    left.Child = new TextBlock { Text = $"-{pr.discount_percent}%", Foreground = Brushes.White, FontWeight = FontWeights.Bold, FontSize = 14, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                    Grid.SetColumn(left, 0);

                    var mid = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
                    var topLine = new StackPanel { Orientation = Orientation.Horizontal };
                    topLine.Children.Add(new TextBlock { Text = pr.promo_code, FontWeight = FontWeights.Bold, FontSize = 13, Foreground = DarkTextBrush });
                    if (isBest)
                    {
                        topLine.Children.Add(new TextBlock { Text = "  ⭐ Giảm nhiều nhất", FontWeight = FontWeights.Bold, FontSize = 11, Foreground = RedAccentBrush });
                    }
                    mid.Children.Add(topLine);
                    mid.Children.Add(new TextBlock { Text = pr.description, FontSize = 11, Foreground = MutedTextBrush, TextTrimming = TextTrimming.CharacterEllipsis });
                    mid.Children.Add(new TextBlock
                    {
                        Text = ev.ok ? $"Tiết kiệm ngay: -{Vnd(ev.discount)}" : ev.hint,
                        FontSize = 11,
                        FontWeight = FontWeights.SemiBold,
                        Foreground = ev.ok ? GreenDarkBrush : RedAccentBrush,
                        TextWrapping = TextWrapping.Wrap,
                        Margin = new Thickness(0, 2, 0, 0)
                    });
                    Grid.SetColumn(mid, 1);

                    var rightBtn = new Button
                    {
                        Content = isSel ? "✓ Đang dùng" : (ev.ok ? "Chọn" : "Chưa đủ"),
                        IsEnabled = ev.ok,
                        Style = (Style)FindResource(isSel ? "PrimaryPillButton" : "OutlineButton"),
                        Padding = new Thickness(12, 4, 12, 4),
                        VerticalAlignment = VerticalAlignment.Center
                    };
                    rightBtn.Click += (s, e) =>
                    {
                        _selectedVoucherCode = isSel ? "" : pr.promo_code;
                        UpdateCartSelectionAndTotals();
                        RenderWpfVoucherPickerContent();
                    };
                    Grid.SetColumn(rightBtn, 2);

                    g.Children.Add(left);
                    g.Children.Add(mid);
                    g.Children.Add(rightBtn);
                    card.Child = g;
                    if (ev.ok)
                    {
                        card.MouseLeftButtonDown += (s, e) =>
                        {
                            _selectedVoucherCode = isSel ? "" : pr.promo_code;
                            UpdateCartSelectionAndTotals();
                            RenderWpfVoucherPickerContent();
                        };
                    }
                    WpfVpVoucherList.Children.Add(card);
                }
            }

            if (TxtWpfVpFooter != null)
            {
                var cur = evaluated.FirstOrDefault(x => x.pr.promo_code == _selectedVoucherCode);
                TxtWpfVpFooter.Text = cur.pr != null && cur.ev.ok
                    ? $"Đang áp dụng {cur.pr.promo_code} • Tiết kiệm -{Vnd(cur.ev.discount)}"
                    : $"Có {evaluated.Count(x => x.ev.ok)} mã Voucher đủ điều kiện";
            }
        }

        private void ChkCartSelectAll_Changed(object sender, RoutedEventArgs e)
        {
            if (_isUpdatingUi) return;
            bool checkAll = ChkCartSelectAll.IsChecked == true;
            _selectedCartIds.Clear();
            _uncheckedCartIds.Clear();
            foreach (var c in _cachedCart)
            {
                if (checkAll) _selectedCartIds.Add(c.cart_id);
                else _uncheckedCartIds.Add(c.cart_id);
            }
            RenderCartAndCheckout();
        }

        private async void BtnRemoveSelectedCart_Click(object sender, RoutedEventArgs e)
        {
            var ids = _cachedCart.Where(c => _selectedCartIds.Contains(c.cart_id)).Select(c => c.cart_id).ToList();
            if (ids.Count == 0) return;
            foreach (var id in ids)
            {
                if (id < 0) _guestCart.RemoveAll(g => g.cart_id == id);
                else await _http.DeleteAsync($"/api/app/cart/{id}");
                _selectedCartIds.Remove(id);
                _uncheckedCartIds.Remove(id);
            }
            ShowToast($"🗑️ Đã xóa {ids.Count} sản phẩm đã chọn khỏi giỏ hàng.");
            await LoadAppDataAsync();
        }

        private void BtnClearVoucher_Click(object sender, RoutedEventArgs e)
        {
            _selectedVoucherCode = "";
            UpdateCartSelectionAndTotals();
        }

        private void RecalculateCartSummary()
        {
            var selectedItems = _cachedCart.Where(i => _selectedCartIds.Contains(i.cart_id)).ToList();
            double subtotal = selectedItems.Sum(i => i.price * i.quantity);

            var pr = !string.IsNullOrEmpty(_selectedVoucherCode)
                ? _cachedPromos.FirstOrDefault(x => x.promo_code == _selectedVoucherCode)
                : null;

            var ev = TinhTienGiamVoucher(pr, selectedItems);
            double discount = ev.discount;
            TxtVoucherHint.Text = ev.hint;
            TxtVoucherHint.Foreground = pr == null ? MutedTextBrush : (ev.ok ? GreenDarkBrush : RedAccentBrush);

            TxtCartSubtotal.Text = Vnd(subtotal);
            TxtCartDiscount.Text = "-" + Vnd(discount);
            TxtCartFinalTotal.Text = Vnd(Math.Max(0, subtotal - discount));
            if (BtnCheckoutSubmit != null && BtnCheckoutSubmit.IsEnabled)
            {
                BtnCheckoutSubmit.Content = selectedItems.Count > 0
                    ? $"✓ Mua Hàng ({selectedItems.Count} món) • Tiếp Tục Mua Sắm"
                    : "✓ Chọn Sản Phẩm Để Đặt Hàng";
            }
        }

        private async Task CapNhatSoLuongGioHangAsync(int cartId, int newQty)
        {
            if (newQty <= 0)
            {
                await XoaMonKhoiGioHangAsync(cartId);
                return;
            }
            if (cartId < 0)
            {
                var g = _guestCart.FirstOrDefault(x => x.cart_id == cartId);
                if (g != null)
                {
                    if (newQty > g.stock_quantity)
                    {
                        ShowToast($"Kho chỉ còn {g.stock_quantity} sản phẩm!", true);
                        return;
                    }
                    g.quantity = newQty;
                }
                await LoadAppDataAsync();
                return;
            }
            var payload = new { quantity = newQty };
            var res = await _http.PutAsync($"/api/app/cart/{cartId}", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            if (!res.IsSuccessStatusCode)
            {
                try
                {
                    using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
                    if (doc.RootElement.TryGetProperty("message", out var m)) ShowToast(m.GetString() ?? "Không thể cập nhật số lượng!", true);
                }
                catch { }
            }
            await LoadAppDataAsync();
        }

        private async Task XoaMonKhoiGioHangAsync(int cartId)
        {
            _selectedCartIds.Remove(cartId);
            _uncheckedCartIds.Remove(cartId);
            if (cartId < 0)
            {
                _guestCart.RemoveAll(g => g.cart_id == cartId);
                await LoadAppDataAsync();
                return;
            }
            await _http.DeleteAsync($"/api/app/cart/{cartId}");
            await LoadAppDataAsync();
        }

        // THANH TOÁN KHÔNG CẦN LOGIN + TÁCH ĐƠN -> THÔNG BÁO NHẤP NHÁY -> QUAY VỀ TRANG MUA SẮM
        private async void DatHangThanhToan_Click(object sender, RoutedEventArgs e)
        {
            if (_cachedCart.Count == 0)
            {
                ShowToast("Giỏ hàng đang trống. Hãy thêm sản phẩm trước khi thanh toán!", true);
                return;
            }

            var selectedItems = _cachedCart
                .Where(i => _selectedCartIds.Contains(i.cart_id))
                .ToList();
            if (selectedItems.Count == 0)
            {
                ShowToast("Vui lòng tích chọn ít nhất 1 sản phẩm trong giỏ hàng để đặt hàng!", true);
                return;
            }

            string custName = TxtGuestName.Text.Trim();
            string custPhone = TxtGuestPhone.Text.Trim();
            if (string.IsNullOrEmpty(custName) && _currentUser != null) custName = _currentUser.full_name;
            if (string.IsNullOrEmpty(custPhone) && _currentUser != null) custPhone = _currentUser.phone;
            if (string.IsNullOrEmpty(custName) || string.IsNullOrEmpty(custPhone))
            {
                ShowToast("Vui lòng nhập Họ tên và Số điện thoại người nhận!", true);
                return;
            }

            string addr = TxtNewCheckoutAddress.Text.Trim();
            if (string.IsNullOrEmpty(addr) && _currentUser != null && CboCheckoutAddress.SelectedItem != null)
            {
                addr = CboCheckoutAddress.SelectedItem.ToString();
            }
            if (string.IsNullOrEmpty(addr))
            {
                ShowToast("Vui lòng chọn hoặc nhập địa chỉ giao hàng!", true);
                return;
            }

            string promoCode = _selectedVoucherCode ?? "";
            string payment = (CboPaymentMethod.SelectedItem as ComboBoxItem)?.Content?.ToString() ?? "Thanh toán khi nhận hàng (COD)";

            try
            {
                BtnCheckoutSubmit.IsEnabled = false;
                BtnCheckoutSubmit.Content = "Đang xử lý đơn hàng...";

                object payload = _currentUser != null
                    ? new
                    {
                        user_id = _currentUser.user_id,
                        customer_name = custName,
                        customer_phone = custPhone,
                        shipping_address = addr,
                        promo_code = promoCode,
                        payment_method = payment,
                        selected_cart_ids = selectedItems.Select(i => i.cart_id).ToList()
                    }
                    : new
                    {
                        user_id = 0,
                        customer_name = custName,
                        customer_phone = custPhone,
                        shipping_address = addr,
                        promo_code = promoCode,
                        payment_method = payment,
                        guest_items = selectedItems.Select(i => new { product_id = i.product_id, quantity = i.quantity }).ToList()
                    };

                var res = await _http.PostAsync("/api/app/checkout", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                bool ok = doc.RootElement.GetProperty("success").GetBoolean();
                string msg = doc.RootElement.GetProperty("message").GetString();

                if (ok)
                {
                    if (_currentUser == null)
                    {
                        var placedIds = new HashSet<int>(selectedItems.Select(x => x.cart_id));
                        _guestCart.RemoveAll(g => placedIds.Contains(g.cart_id));
                        if (doc.RootElement.TryGetProperty("data", out var dataEl) && dataEl.TryGetProperty("invoiceCode", out var invEl))
                        {
                            string invCode = invEl.GetString();
                            if (!string.IsNullOrEmpty(invCode) && !_guestInvoiceCodes.Contains(invCode))
                            {
                                _guestInvoiceCodes.Insert(0, invCode);
                            }
                        }
                    }

                    TxtNewCheckoutAddress.Text = "";
                    _selectedVoucherCode = "";
                    foreach (var item in selectedItems)
                    {
                        _selectedCartIds.Remove(item.cart_id);
                        _uncheckedCartIds.Remove(item.cart_id);
                    }

                    // 1. HIỂN THỊ THÔNG BÁO ĐẶT HÀNG NHẤP NHÁY NỔI BẬT
                    ShowToast("🎉 " + msg, false, false, 5500);

                    // 2. NẠP DỮ LIỆU MỚI (các món không được chọn vẫn giữ nguyên trong giỏ)
                    await LoadAppDataAsync();

                    // 3. QUAY VỀ MÀN HÌNH MUA SẮM ĐỂ TIẾP TỤC MUA HÀNG (KHÔNG CHUYỂN ĐẾN CHI TIẾT HÓA ĐƠN)
                    SwitchView("Shop");
                }
                else
                {
                    ShowToast(msg, true, false, 5000);
                }
            }
            finally
            {
                BtnCheckoutSubmit.IsEnabled = true;
                RecalculateCartSummary();
            }
        }

        // ==============================================================================
        // THÔNG BÁO ĐƠN HÀNG
        // ==============================================================================
        private void RenderNotifications()
        {
            NotifsListPanel.Children.Clear();
            if (_cachedNotifs.Count == 0)
            {
                NotifsListPanel.Children.Add(new TextBlock { Text = "Chưa có thông báo nào.", Foreground = MutedTextBrush, FontSize = 13.5 });
                return;
            }

            foreach (var n in _cachedNotifs)
            {
                bool unread = n.is_read == 0;
                var card = new Border
                {
                    Background = unread ? MintSoftBrush : Brushes.White,
                    BorderBrush = unread ? GreenBrush : MintBorderBrush,
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(12),
                    Padding = new Thickness(16, 12, 16, 12),
                    Margin = new Thickness(0, 0, 0, 10)
                };
                var sp = new StackPanel();
                var top = new Grid { Margin = new Thickness(0, 0, 0, 4) };
                top.Children.Add(new TextBlock
                {
                    Text = (unread ? "● " : "") + n.title,
                    FontWeight = FontWeights.Bold,
                    FontSize = 13.5,
                    Foreground = unread ? GreenDarkBrush : DarkTextBrush
                });
                top.Children.Add(new TextBlock
                {
                    Text = n.created_at,
                    HorizontalAlignment = HorizontalAlignment.Right,
                    Foreground = MutedTextBrush,
                    FontSize = 11.5
                });
                sp.Children.Add(top);
                sp.Children.Add(new TextBlock
                {
                    Text = n.message,
                    TextWrapping = TextWrapping.Wrap,
                    Foreground = new SolidColorBrush(Color.FromRgb(51, 65, 85)),
                    FontSize = 13
                });
                card.Child = sp;
                NotifsListPanel.Children.Add(card);
            }
        }

        private async void BtnMarkNotifsRead_Click(object sender, RoutedEventArgs e) => await DanhDauDaDocThongBaoAsync();

        private async Task DanhDauDaDocThongBaoAsync()
        {
            if (_currentUser == null) return;
            var payload = new { target_role = "Customer", user_id = _currentUser.user_id };
            await _http.PostAsync("/api/notifications/read", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            await LoadAppDataAsync();
        }

        // ==============================================================================
        // ĐƠN MUA CỦA TÔI (ƯU TIÊN MỚI NHẤT + GÓC PHẢI MÃ - NGÀY - TIỀN)
        // ==============================================================================
        private void BuildOrderFilterPills()
        {
            OrderFilterPillsPanel.Children.Clear();
            string[] statuses = { "ALL", "Chờ xác nhận", "Đã xác nhận", "Đang giao hàng", "Hoàn thành", "Đã hủy" };
            foreach (var st in statuses)
            {
                var btn = new Button
                {
                    Content = st == "ALL" ? "Tất cả" : st,
                    Style = (Style)FindResource("OutlineButton"),
                    Margin = new Thickness(0, 0, 8, 0),
                    Padding = new Thickness(12, 5, 12, 5),
                    FontSize = 12
                };
                btn.Click += (s, e) =>
                {
                    _activeOrderStatusFilter = st;
                    RenderOrdersView();
                };
                OrderFilterPillsPanel.Children.Add(btn);
            }
        }

        private void RenderOrdersView()
        {
            OrdersListPanel.Children.Clear();
            var filtered = _cachedOrders
                .Where(o => _activeOrderStatusFilter == "ALL" || o.status == _activeOrderStatusFilter)
                .ToList();

            if (filtered.Count == 0)
            {
                OrdersListPanel.Children.Add(new TextBlock
                {
                    Text = _currentUser == null && _cachedOrders.Count == 0
                        ? "Bạn đang ở chế độ khách lẻ mới — chưa có đơn hàng nào. Hãy đặt mua sản phẩm hoặc Đăng nhập để xem lịch sử đơn cũ."
                        : "Chưa có đơn hàng nào khớp bộ lọc.",
                    Foreground = MutedTextBrush,
                    FontSize = 13.5,
                    TextWrapping = TextWrapping.Wrap,
                    Margin = new Thickness(10)
                });
                ClearOrderRightCorner();
                return;
            }

            foreach (var o in filtered)
            {
                bool isSelected = _selectedOrder != null && _selectedOrder.order_id == o.order_id;
                var card = new Border
                {
                    Background = isSelected ? MintSoftBrush : Brushes.White,
                    BorderBrush = isSelected ? GreenBrush : MintBorderBrush,
                    BorderThickness = new Thickness(1.2),
                    CornerRadius = new CornerRadius(12),
                    Padding = new Thickness(14, 12, 14, 12),
                    Margin = new Thickness(0, 0, 0, 10),
                    Cursor = Cursors.Hand
                };

                var sp = new StackPanel();
                var row1 = new Grid { Margin = new Thickness(0, 0, 0, 4) };
                row1.Children.Add(new TextBlock
                {
                    Text = $"{o.invoice_code}  •  {o.created_at}",
                    FontWeight = FontWeights.Bold,
                    FontSize = 13,
                    Foreground = GreenDarkBrush
                });
                row1.Children.Add(new TextBlock
                {
                    Text = o.status,
                    HorizontalAlignment = HorizontalAlignment.Right,
                    FontWeight = FontWeights.Bold,
                    FontSize = 12,
                    Foreground = o.status == "Đã hủy" ? RedAccentBrush : (o.status == "Chờ xác nhận" ? new SolidColorBrush(Color.FromRgb(217, 119, 6)) : GreenBrush)
                });
                sp.Children.Add(row1);

                sp.Children.Add(new TextBlock
                {
                    Text = o.items_summary,
                    TextWrapping = TextWrapping.Wrap,
                    FontSize = 13,
                    FontWeight = FontWeights.SemiBold,
                    Foreground = DarkTextBrush,
                    Margin = new Thickness(0, 2, 0, 4)
                });

                var row3 = new Grid();
                row3.Children.Add(new TextBlock { Text = o.payment_method, FontSize = 11.5, Foreground = MutedTextBrush });
                row3.Children.Add(new TextBlock
                {
                    Text = Vnd(o.final_amount),
                    HorizontalAlignment = HorizontalAlignment.Right,
                    FontWeight = FontWeights.Bold,
                    FontSize = 14.5,
                    Foreground = RedAccentBrush
                });
                sp.Children.Add(row3);

                card.Child = sp;
                card.MouseLeftButtonDown += (s, e) =>
                {
                    DisplayOrderRightCorner(o);
                    RenderOrdersView();
                };
                OrdersListPanel.Children.Add(card);
            }

            var matched = _selectedOrder != null ? filtered.FirstOrDefault(x => x.order_id == _selectedOrder.order_id) : null;
            DisplayOrderRightCorner(matched ?? filtered[0]);
        }

        private void ClearOrderRightCorner()
        {
            _selectedOrder = null;
            if (TxtOrderCornerBadge != null) TxtOrderCornerBadge.Text = "Trống";
            if (TxtOrderCornerCode != null) TxtOrderCornerCode.Text = "-";
            if (TxtOrderCornerDate != null) TxtOrderCornerDate.Text = "-";
            if (TxtOrderCornerTotal != null) TxtOrderCornerTotal.Text = "0 ₫";
            if (TxtOrderCornerStatus != null) TxtOrderCornerStatus.Text = "-";
            if (TxtOrderCornerRecipient != null) TxtOrderCornerRecipient.Text = "Chưa có hóa đơn nào để hiển thị.";
            if (TxtOrderCornerAddr != null) TxtOrderCornerAddr.Text = "Hãy đặt hàng mới hoặc Đăng nhập tài khoản để xem chi tiết hóa đơn.";
            if (TxtOrderCornerPayment != null) TxtOrderCornerPayment.Text = "";

            if (OrderCornerItemsList != null)
            {
                OrderCornerItemsList.Children.Clear();
                OrderCornerItemsList.Children.Add(new TextBlock
                {
                    Text = "Chưa có dữ liệu sản phẩm trong hóa đơn.",
                    Foreground = MutedTextBrush,
                    FontSize = 12.5,
                    TextWrapping = TextWrapping.Wrap
                });
            }

            if (BtnExportOrderPdf != null) BtnExportOrderPdf.Visibility = Visibility.Collapsed;
            if (BtnReorderMyOrder != null) BtnReorderMyOrder.Visibility = Visibility.Collapsed;
            if (BtnCancelMyOrder != null) BtnCancelMyOrder.Visibility = Visibility.Collapsed;
        }

        private void DisplayOrderRightCorner(OrderModel o)
        {
            _selectedOrder = o;
            TxtOrderCornerBadge.Text = o.invoice_code;
            TxtOrderCornerCode.Text = o.invoice_code;
            TxtOrderCornerDate.Text = (o.created_at ?? "").Length >= 10 ? o.created_at.Substring(0, 10) : o.created_at;
            TxtOrderCornerTotal.Text = Vnd(o.final_amount);
            TxtOrderCornerStatus.Text = o.status;
            string mstKhach = string.IsNullOrWhiteSpace(o.tax_code) ? "Khách lẻ (Cá nhân)" : o.tax_code;
            TxtOrderCornerRecipient.Text = $"{o.customer_name} • MST KH: {mstKhach}";
            TxtOrderCornerAddr.Text = $"Địa chỉ: {o.shipping_address}";
            TxtOrderCornerPayment.Text = $"Thanh toán: {o.payment_method}";

            OrderCornerItemsList.Children.Clear();
            if (o.details != null && o.details.Count > 0)
            {
                foreach (var d in o.details)
                {
                    var g = new Grid { Margin = new Thickness(0, 0, 0, 6) };
                    var leftSp = new StackPanel { Margin = new Thickness(0, 0, 105, 0) };
                    leftSp.Children.Add(new TextBlock { Text = d.product_name, FontWeight = FontWeights.Bold, FontSize = 12.5, Foreground = DarkTextBrush, TextTrimming = TextTrimming.CharacterEllipsis });
                    leftSp.Children.Add(new TextBlock { Text = $"SL: {d.quantity} × Đơn giá: {Vnd(d.unit_price)}", FontSize = 11.5, Foreground = MutedTextBrush });
                    g.Children.Add(leftSp);
                    g.Children.Add(new TextBlock { Text = Vnd(d.line_total), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center, FontWeight = FontWeights.Bold, FontSize = 12.5, Foreground = DarkTextBrush });
                    OrderCornerItemsList.Children.Add(g);
                }
            }
            else
            {
                OrderCornerItemsList.Children.Add(new TextBlock { Text = o.items_summary, TextWrapping = TextWrapping.Wrap, FontSize = 12.5 });
            }

            OrderCornerItemsList.Children.Add(new Border
            {
                BorderBrush = MintBorderBrush,
                BorderThickness = new Thickness(0, 1, 0, 0),
                Margin = new Thickness(0, 6, 0, 6)
            });

            var rowRaw = new Grid { Margin = new Thickness(0, 0, 0, 3) };
            rowRaw.Children.Add(new TextBlock { Text = "Cộng tổng tiền hàng (∑ SL × Đơn giá):", FontSize = 12, Foreground = DarkTextBrush });
            rowRaw.Children.Add(new TextBlock { Text = Vnd(o.total_amount), HorizontalAlignment = HorizontalAlignment.Right, FontWeight = FontWeights.Bold, FontSize = 12 });
            OrderCornerItemsList.Children.Add(rowRaw);

            var rowDisc = new Grid { Margin = new Thickness(0, 0, 0, 4) };
            string pTag = !string.IsNullOrEmpty(o.promo_code) ? $" ({o.promo_code})" : "";
            rowDisc.Children.Add(new TextBlock { Text = $"Trừ Voucher khuyến mãi{pTag}:", FontSize = 12, Foreground = GreenDarkBrush });
            rowDisc.Children.Add(new TextBlock { Text = $"-{Vnd(o.discount_amount)}", HorizontalAlignment = HorizontalAlignment.Right, FontWeight = FontWeights.Bold, FontSize = 12, Foreground = GreenDarkBrush });
            OrderCornerItemsList.Children.Add(rowDisc);

            var rowNet = new Grid();
            rowNet.Children.Add(new TextBlock { Text = "THỰC THU (Tổng tiền − Voucher):", FontWeight = FontWeights.Bold, FontSize = 13, Foreground = DarkTextBrush });
            rowNet.Children.Add(new TextBlock { Text = Vnd(o.final_amount), HorizontalAlignment = HorizontalAlignment.Right, FontWeight = FontWeights.Bold, FontSize = 14, Foreground = RedAccentBrush });
            OrderCornerItemsList.Children.Add(rowNet);

            if (BtnExportOrderPdf != null) BtnExportOrderPdf.Visibility = Visibility.Visible;
            BtnReorderMyOrder.Visibility = _currentUser != null ? Visibility.Visible : Visibility.Collapsed;
            BtnCancelMyOrder.Visibility = o.status == "Chờ xác nhận" ? Visibility.Visible : Visibility.Collapsed;
        }

        private void BtnExportOrderPdf_Click(object sender, RoutedEventArgs e)
        {
            if (_selectedOrder == null) return;
            var o = _selectedOrder;
            try
            {
                var rowsSb = new StringBuilder();
                if (o.details != null && o.details.Count > 0)
                {
                    foreach (var d in o.details)
                    {
                        rowsSb.Append($"<tr><td><b>{System.Net.WebUtility.HtmlEncode(d.product_name)}</b></td><td align='center'>{d.quantity}</td><td align='right'>{Vnd(d.unit_price)}</td><td align='right'><b>{Vnd(d.line_total)}</b></td></tr>");
                    }
                }
                else
                {
                    rowsSb.Append($"<tr><td><b>{System.Net.WebUtility.HtmlEncode(o.items_summary)}</b></td><td align='center'>1</td><td align='right'>{Vnd(o.total_amount)}</td><td align='right'><b>{Vnd(o.total_amount)}</b></td></tr>");
                }

                string html = $@"<!DOCTYPE html>
<html lang='vi'>
<head>
<meta charset='UTF-8'>
<title>Hóa Đơn {o.invoice_code} - Điện Máy Việt</title>
<script src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'></script>
<script src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'></script>
<style>
  body {{ font-family: 'Segoe UI', Arial, sans-serif; background:#f2f9f5; padding:24px; color:#0f291e; }}
  .sheet {{ width:710px; margin:0 auto; background:#fff; padding:24px; border-radius:12px; border:1px solid #bbf7d0; box-sizing:border-box; }}
  .toolbar {{ width:710px; margin:0 auto 12px; display:flex; gap:10px; justify-content:flex-end; }}
  .btn {{ padding:8px 16px; border-radius:99px; border:none; font-weight:bold; cursor:pointer; }}
  @media print {{ .toolbar {{ display:none; }} body {{ background:#fff; padding:0; }} .sheet {{ border:none; width:100%; }} }}
</style>
</head>
<body>
<div class='toolbar'>
  <button class='btn' style='background:#dc2626;color:#fff;' onclick='savePdf()'>Tải File PDF ({o.invoice_code}.pdf)</button>
  <button class='btn' style='background:#15803d;color:#fff;' onclick='window.print()'>In Hóa Đơn A4</button>
</div>
<div class='sheet' id='invoiceSheet'>
  <div style='text-align:center;border-bottom:2px solid #16a34a;padding-bottom:12px;margin-bottom:16px;'>
    <h2 style='margin:0;color:#15803d;'>HÓA ĐƠN GIÁ TRỊ GIA TĂNG — ĐIỆN MÁY VIỆT</h2>
    <div>Mã hóa đơn: <b>{o.invoice_code}</b> | MST Cửa hàng: <b>0316889922</b> | Ngày lập: <b>{o.created_at}</b></div>
    <div style='font-size:12px;color:#475569;margin-top:3px;'>MST Khách hàng: <b>{(string.IsNullOrWhiteSpace(o.tax_code) ? "Khách lẻ (Cá nhân)" : o.tax_code)}</b></div>
  </div>
  <table style='width:100%;border-collapse:collapse;margin-bottom:14px;' border='1' bordercolor='#bbf7d0' cellpadding='7'>
    <thead style='background:#ecfdf5;'><tr><th align='left'>Món hàng</th><th>SL</th><th align='right'>Đơn giá</th><th align='right'>Thành tiền (SL × Đơn giá)</th></tr></thead>
    <tbody>{rowsSb}</tbody>
  </table>
  <div style='background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:12px;margin-bottom:14px;'>
    <div style='display:flex;justify-content:space-between;margin-bottom:4px;'><span>1. Tổng tiền ban đầu:</span><b>{Vnd(o.total_amount)}</b></div>
    <div style='display:flex;justify-content:space-between;margin-bottom:4px;color:#15803d;'><span>2. Trừ Voucher khuyến mãi {(string.IsNullOrEmpty(o.promo_code) ? "" : "(" + o.promo_code + ")")}:</span><b>-{Vnd(o.discount_amount)}</b></div>
    <div style='display:flex;justify-content:space-between;border-top:1px solid #bbf7d0;padding-top:6px;font-size:17px;color:#dc2626;'><b>3. THỰC PHẢI TRẢ:</b><b>{Vnd(o.final_amount)}</b></div>
  </div>
  <div style='margin-bottom:5px;'><b>Khách hàng:</b> {System.Net.WebUtility.HtmlEncode(o.customer_name)}</div>
  <div style='margin-bottom:5px;'><b>Địa chỉ nhận hàng:</b> {System.Net.WebUtility.HtmlEncode(o.shipping_address)}</div>
  <div><b>Thanh toán:</b> {System.Net.WebUtility.HtmlEncode(o.payment_method)} | <b>Trạng thái:</b> {System.Net.WebUtility.HtmlEncode(o.status)}</div>
</div>
<script>
async function savePdf() {{
  const el = document.getElementById('invoiceSheet');
  if (typeof html2canvas !== 'undefined' && window.jspdf && window.jspdf.jsPDF) {{
    const canvas = await html2canvas(el, {{ scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false }});
    const pdf = new window.jspdf.jsPDF({{ orientation: 'portrait', unit: 'mm', format: 'a4' }});
    const imgW = 190;
    const imgH = (canvas.height * imgW) / canvas.width;
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', 10, 10, imgW, imgH);
    pdf.save('HoaDon_{o.invoice_code}_DienMayViet.pdf');
  }} else {{ window.print(); }}
}}
window.onload = () => setTimeout(savePdf, 350);
</script>
</body>
</html>";

                string outPath = Path.Combine(Path.GetTempPath(), $"HoaDon_{o.invoice_code}_DienMayViet.html");
                File.WriteAllText(outPath, html, Encoding.UTF8);
                Process.Start(new ProcessStartInfo { FileName = outPath, UseShellExecute = true });
                ShowToast($"📄 Đã mở trình xuất PDF / In hóa đơn #{o.invoice_code}!");
            }
            catch (Exception ex)
            {
                ShowToast("Lỗi xuất hóa đơn PDF: " + ex.Message, true);
            }
        }

        private async void MuaLaiDonHang_Click(object sender, RoutedEventArgs e)
        {
            if (_selectedOrder == null || _currentUser == null) return;
            var payload = new { user_id = _currentUser.user_id };
            var res = await _http.PostAsync($"/api/app/orders/{_selectedOrder.order_id}/reorder", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            string msg = doc.RootElement.GetProperty("message").GetString();
            ShowToast(ok ? "🔄 " + msg : msg, !ok);

            if (ok)
            {
                var readdedIds = new HashSet<int>();
                if (doc.RootElement.TryGetProperty("data", out var dataEl) && dataEl.TryGetProperty("cart_ids", out var idsEl) && idsEl.ValueKind == JsonValueKind.Array)
                {
                    foreach (var el in idsEl.EnumerateArray()) readdedIds.Add(el.GetInt32());
                }

                await LoadAppDataAsync();
                if (readdedIds.Count > 0)
                {
                    _uncheckedCartIds.Clear();
                    _selectedCartIds.Clear();
                    foreach (var item in _cachedCart)
                    {
                        if (readdedIds.Contains(item.cart_id)) _selectedCartIds.Add(item.cart_id);
                        else _uncheckedCartIds.Add(item.cart_id);
                    }
                    RenderCartAndCheckout();
                }
                SwitchView("Cart");
            }
        }

        private async void HuyDonHang_Click(object sender, RoutedEventArgs e)
        {
            if (_selectedOrder == null) return;
            var payload = new { user_id = _currentUser?.user_id ?? 0, invoice_code = _selectedOrder.invoice_code };
            var res = await _http.PostAsync($"/api/app/orders/{_selectedOrder.order_id}/cancel", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            ShowToast(doc.RootElement.GetProperty("message").GetString(), !ok);
            await LoadAppDataAsync();
        }

        // ==============================================================================
        // TÀI KHOẢN, ĐỔI MẬT KHẨU & SỔ ĐỊA CHỈ
        // ==============================================================================
        private async void BtnSaveProfile_Click(object sender, RoutedEventArgs e)
        {
            if (_currentUser == null) return;
            var payload = new
            {
                full_name = TxtProfName.Text.Trim(),
                phone = TxtProfPhone.Text.Trim(),
                email = TxtProfEmail.Text.Trim(),
                tax_code = (TxtProfTaxCode?.Text ?? "").Trim()
            };
            var res = await _http.PutAsync($"/api/app/profile/{_currentUser.user_id}", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            string msg = doc.RootElement.GetProperty("message").GetString();

            if (ok)
            {
                _currentUser.full_name = payload.full_name;
                _currentUser.phone = payload.phone;
                _currentUser.email = payload.email;
                _currentUser.tax_code = payload.tax_code;
                UpdateAuthUIState();
            }
            ShowToast(msg, !ok);
        }

        private async void BtnChangePassword_Click(object sender, RoutedEventArgs e)
        {
            if (_currentUser == null) return;
            var payload = new
            {
                old_password = TxtOldPass.Password.Trim(),
                new_password = TxtNewPass.Password.Trim()
            };
            var res = await _http.PutAsync($"/api/app/change-password/{_currentUser.user_id}", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            string msg = doc.RootElement.GetProperty("message").GetString();
            if (ok)
            {
                TxtOldPass.Password = "";
                TxtNewPass.Password = "";
            }
            ShowToast(msg, !ok);
        }

        private void RenderAddressesView()
        {
            AddressCardsPanel.Children.Clear();
            if (_cachedAddresses.Count == 0)
            {
                AddressCardsPanel.Children.Add(new TextBlock { Text = "Chưa có địa chỉ giao hàng nào trong sổ.", Foreground = MutedTextBrush, FontSize = 13 });
                return;
            }

            foreach (var a in _cachedAddresses)
            {
                var card = new Border
                {
                    Background = new SolidColorBrush(Color.FromRgb(248, 250, 252)),
                    BorderBrush = MintBorderBrush,
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(10),
                    Padding = new Thickness(12, 10, 12, 10),
                    Margin = new Thickness(0, 0, 0, 8)
                };
                var g = new Grid();
                var sp = new StackPanel { Margin = new Thickness(0, 0, 70, 0) };
                sp.Children.Add(new TextBlock
                {
                    Text = $"[{a.label}] {a.recipient_name}  •  {a.phone}",
                    FontWeight = FontWeights.Bold,
                    FontSize = 13,
                    Foreground = DarkTextBrush
                });
                sp.Children.Add(new TextBlock
                {
                    Text = a.shipping_address,
                    Foreground = MutedTextBrush,
                    FontSize = 12.5,
                    TextWrapping = TextWrapping.Wrap,
                    Margin = new Thickness(0, 2, 0, 0)
                });
                g.Children.Add(sp);

                var btnDel = new Button
                {
                    Content = "Xóa",
                    HorizontalAlignment = HorizontalAlignment.Right,
                    VerticalAlignment = VerticalAlignment.Center,
                    Padding = new Thickness(10, 4, 10, 4),
                    Background = new SolidColorBrush(Color.FromRgb(254, 226, 226)),
                    Foreground = RedAccentBrush,
                    BorderThickness = new Thickness(0),
                    FontWeight = FontWeights.SemiBold,
                    Cursor = Cursors.Hand
                };
                btnDel.Click += async (s, e) =>
                {
                    await _http.DeleteAsync($"/api/app/address/{a.address_id}?userId={_currentUser.user_id}");
                    ShowToast("Đã xóa địa chỉ giao hàng.");
                    await LoadAppDataAsync();
                };
                g.Children.Add(btnDel);

                card.Child = g;
                AddressCardsPanel.Children.Add(card);
            }
        }

        private async void BtnAddAddress_Click(object sender, RoutedEventArgs e)
        {
            if (_currentUser == null) return;
            string name = TxtAddrName.Text.Trim();
            string phone = TxtAddrPhone.Text.Trim();
            string addr = TxtAddrDetail.Text.Trim();
            string label = (CboAddrLabel.SelectedItem as ComboBoxItem)?.Content?.ToString() ?? "Nhà riêng";

            var payload = new { user_id = _currentUser.user_id, recipient_name = name, phone, shipping_address = addr, label };
            var res = await _http.PostAsync("/api/app/address", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
            string json = await res.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            bool ok = doc.RootElement.GetProperty("success").GetBoolean();
            string msg = doc.RootElement.GetProperty("message").GetString();
            if (ok) TxtAddrDetail.Text = "";
            ShowToast(msg, !ok);
            await LoadAppDataAsync();
        }
    }
}
