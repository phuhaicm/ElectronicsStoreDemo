using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;

namespace DienMayVietApp
{
    public partial class AuthWindow : Window
    {
        private readonly HttpClient _http;
        private readonly JsonSerializerOptions _jsonOpts = new() { PropertyNameCaseInsensitive = true };

        public UserModel AuthenticatedUser { get; private set; }

        public AuthWindow(HttpClient http, bool startInRegisterTab = false)
        {
            InitializeComponent();
            _http = http;
            MouseLeftButtonDown += (s, e) => { try { DragMove(); } catch { } };
            if (startInRegisterTab) SwitchTab(false);
            else SwitchTab(true);
        }

        private void SwitchTab(bool isLogin)
        {
            AlertBox.Visibility = Visibility.Collapsed;
            if (isLogin)
            {
                TxtAuthHeader.Text = "Chào mừng bạn trở lại!";
                PanelLogin.Visibility = Visibility.Visible;
                PanelRegister.Visibility = Visibility.Collapsed;
                BtnTabLogin.Background = new SolidColorBrush(Color.FromRgb(22, 163, 74));
                BtnTabLogin.Foreground = Brushes.White;
                BtnTabRegister.Background = Brushes.Transparent;
                BtnTabRegister.Foreground = new SolidColorBrush(Color.FromRgb(71, 85, 105));
            }
            else
            {
                TxtAuthHeader.Text = "Tạo tài khoản mua sắm mới";
                PanelLogin.Visibility = Visibility.Collapsed;
                PanelRegister.Visibility = Visibility.Visible;
                BtnTabRegister.Background = new SolidColorBrush(Color.FromRgb(22, 163, 74));
                BtnTabRegister.Foreground = Brushes.White;
                BtnTabLogin.Background = Brushes.Transparent;
                BtnTabLogin.Foreground = new SolidColorBrush(Color.FromRgb(71, 85, 105));
            }
        }

        private void ShowError(string msg)
        {
            TxtAlertMsg.Text = msg;
            AlertBox.Visibility = Visibility.Visible;
        }

        private void BtnClose_Click(object sender, RoutedEventArgs e)
        {
            DialogResult = false;
            Close();
        }

        private void BtnTabLogin_Click(object sender, RoutedEventArgs e) => SwitchTab(true);
        private void BtnTabRegister_Click(object sender, RoutedEventArgs e) => SwitchTab(false);

        private void BtnFillDemo_Click(object sender, RoutedEventArgs e)
        {
            TxtLoginUser.Text = "khachhang1";
            TxtLoginPass.Password = "123456";
            TxtLoginPassVisible.Text = "123456";
        }

        private void ChkShowLoginPass_Changed(object sender, RoutedEventArgs e)
        {
            if (ChkShowLoginPass.IsChecked == true)
            {
                TxtLoginPassVisible.Text = TxtLoginPass.Password;
                TxtLoginPass.Visibility = Visibility.Collapsed;
                TxtLoginPassVisible.Visibility = Visibility.Visible;
            }
            else
            {
                TxtLoginPass.Password = TxtLoginPassVisible.Text;
                TxtLoginPassVisible.Visibility = Visibility.Collapsed;
                TxtLoginPass.Visibility = Visibility.Visible;
            }
        }

        private async void BtnSubmitLogin_Click(object sender, RoutedEventArgs e)
        {
            string username = TxtLoginUser.Text.Trim();
            string password = (ChkShowLoginPass.IsChecked == true ? TxtLoginPassVisible.Text : TxtLoginPass.Password).Trim();
            if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(password))
            {
                ShowError("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");
                return;
            }

            try
            {
                BtnSubmitLogin.IsEnabled = false;
                BtnSubmitLogin.Content = "Đang xác thực...";

                var payload = new { username, password, required_role = "Customer" };
                var res = await _http.PostAsync("/api/auth/login", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);

                if (doc.RootElement.GetProperty("success").GetBoolean())
                {
                    AuthenticatedUser = JsonSerializer.Deserialize<UserModel>(doc.RootElement.GetProperty("user").GetRawText(), _jsonOpts);
                    DialogResult = true;
                    Close();
                }
                else
                {
                    ShowError(doc.RootElement.GetProperty("message").GetString() ?? "Đăng nhập thất bại.");
                }
            }
            catch (Exception ex)
            {
                ShowError("Lỗi kết nối máy chủ: " + ex.Message);
            }
            finally
            {
                BtnSubmitLogin.IsEnabled = true;
                BtnSubmitLogin.Content = "Đăng Nhập Ngay";
            }
        }

        private async void BtnSubmitRegister_Click(object sender, RoutedEventArgs e)
        {
            string fullName = TxtRegFullName.Text.Trim();
            string phone = TxtRegPhone.Text.Trim();
            string username = TxtRegUser.Text.Trim();
            string email = TxtRegEmail.Text.Trim();
            string defaultAddr = TxtRegAddress.Text.Trim();
            string pass = TxtRegPass.Password.Trim();
            string confirm = TxtRegConfirm.Password.Trim();

            if (string.IsNullOrEmpty(fullName) || string.IsNullOrEmpty(phone) || string.IsNullOrEmpty(username) || string.IsNullOrEmpty(pass))
            {
                ShowError("Vui lòng điền đầy đủ các thông tin bắt buộc (*).");
                return;
            }
            if (pass.Length < 4)
            {
                ShowError("Mật khẩu phải có ít nhất 4 ký tự.");
                return;
            }
            if (pass != confirm)
            {
                ShowError("Mật khẩu xác nhận không khớp.");
                return;
            }

            try
            {
                BtnSubmitRegister.IsEnabled = false;
                BtnSubmitRegister.Content = "Đang tạo tài khoản...";

                var payload = new
                {
                    username,
                    password = pass,
                    full_name = fullName,
                    email,
                    phone,
                    default_address = defaultAddr
                };
                var res = await _http.PostAsync("/api/auth/register", new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"));
                string json = await res.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);

                if (doc.RootElement.GetProperty("success").GetBoolean())
                {
                    AuthenticatedUser = JsonSerializer.Deserialize<UserModel>(doc.RootElement.GetProperty("user").GetRawText(), _jsonOpts);
                    DialogResult = true;
                    Close();
                }
                else
                {
                    ShowError(doc.RootElement.GetProperty("message").GetString() ?? "Đăng ký thất bại.");
                }
            }
            catch (Exception ex)
            {
                ShowError("Lỗi kết nối máy chủ: " + ex.Message);
            }
            finally
            {
                BtnSubmitRegister.IsEnabled = true;
                BtnSubmitRegister.Content = "Tạo Tài Khoản & Mua Sắm Ngay";
            }
        }
    }
}
