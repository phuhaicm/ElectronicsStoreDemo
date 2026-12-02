using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace DienMayVietApp
{
    public static class ImageHelper
    {
        private static readonly HttpClient _imgClient = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
        private static readonly ConcurrentDictionary<string, ImageSource> _cache = new();

        static ImageHelper()
        {
            _imgClient.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
            _imgClient.DefaultRequestHeaders.Accept.ParseAdd("image/jpeg, image/png, */*;q=0.5");
        }

        public static ImageSource GetCategoryFallback(string category)
        {
            string cat = (category ?? "Thiết bị").Trim();
            string cacheKey = "fallback_" + cat;
            if (_cache.TryGetValue(cacheKey, out var cached)) return cached;

            var visual = new DrawingVisual();
            using (var dc = visual.RenderOpen())
            {
                var bgBrush = new LinearGradientBrush(
                    Color.FromRgb(236, 253, 245),
                    Color.FromRgb(209, 250, 229),
                    45);
                dc.DrawRoundedRectangle(bgBrush, null, new Rect(0, 0, 200, 140), 12, 12);

                string iconGlyph = cat switch
                {
                    "Smartphone" => "📱",
                    "Laptop" => "💻",
                    "Tablet" => "📲",
                    "Linh kiện PC" => "🖥️",
                    _ => "🎧"
                };

                var iconText = new FormattedText(
                    iconGlyph,
                    System.Globalization.CultureInfo.CurrentCulture,
                    FlowDirection.LeftToRight,
                    new Typeface("Segoe UI Emoji"),
                    36,
                    Brushes.SeaGreen,
                    1.0);
                dc.DrawText(iconText, new Point((200 - iconText.Width) / 2, 34));

                var labelText = new FormattedText(
                    cat.ToUpperInvariant(),
                    System.Globalization.CultureInfo.CurrentCulture,
                    FlowDirection.LeftToRight,
                    new Typeface("Segoe UI"),
                    11,
                    new SolidColorBrush(Color.FromRgb(21, 128, 61)),
                    1.0);
                dc.DrawText(labelText, new Point((200 - labelText.Width) / 2, 92));
            }

            var rtb = new RenderTargetBitmap(200, 140, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(visual);
            rtb.Freeze();
            _cache[cacheKey] = rtb;
            return rtb;
        }

        public static async Task<ImageSource> LoadImageAsync(string url, string category)
        {
            if (string.IsNullOrWhiteSpace(url))
                return GetCategoryFallback(category);

            url = url.Replace("auto=format", "fm=jpg")
                     .Replace("photo-1695048133142-1a20484d2569", "photo-1510557880182-3d4d3cba35a5");

            if (_cache.TryGetValue(url, out var existing))
                return existing;

            try
            {
                byte[] bytes = await _imgClient.GetByteArrayAsync(url).ConfigureAwait(false);
                using var ms = new MemoryStream(bytes);
                var bmp = new BitmapImage();
                bmp.BeginInit();
                bmp.CacheOption = BitmapCacheOption.OnLoad;
                bmp.DecodePixelWidth = 360;
                bmp.StreamSource = ms;
                bmp.EndInit();
                bmp.Freeze();
                _cache[url] = bmp;
                return bmp;
            }
            catch
            {
                return GetCategoryFallback(category);
            }
        }
    }
}
