using System;
using System.Collections.Generic;

namespace DienMayVietApp
{
    public class UserModel
    {
        public int user_id { get; set; }
        public string username { get; set; } = "";
        public string full_name { get; set; } = "";
        public string email { get; set; } = "";
        public string phone { get; set; } = "";
        public string tax_code { get; set; } = "";
        public string role { get; set; } = "Customer";
    }

    public class ProductModel
    {
        public int product_id { get; set; }
        public string product_name { get; set; } = "";
        public string category { get; set; } = "";
        public string brand { get; set; } = "";
        public double price { get; set; }
        public int stock_quantity { get; set; }
        public string supplier_name { get; set; } = "";
        public int warranty_months { get; set; } = 12;
        public string image_url { get; set; } = "";
        public string description { get; set; } = "";
        public double? avg_rating { get; set; }
        public int review_count { get; set; }
        public int sold_count { get; set; }
        public bool is_wishlisted { get; set; }
    }

    public class CartItemModel
    {
        public int cart_id { get; set; }
        public int product_id { get; set; }
        public int quantity { get; set; }
        public string product_name { get; set; } = "";
        public double price { get; set; }
        public int stock_quantity { get; set; }
        public string category { get; set; } = "";
        public string image_url { get; set; } = "";
    }

    public class PromoDetailModel
    {
        public int promo_detail_id { get; set; }
        public string promo_code { get; set; } = "";
        public int product_id { get; set; }
        public string product_name { get; set; } = "";
        public int min_qty { get; set; } = 1;
        public string note { get; set; } = "";
    }

    public class CampaignModel
    {
        public int campaign_id { get; set; }
        public string campaign_code { get; set; } = "";
        public string campaign_name { get; set; } = "";
        public string start_date { get; set; } = "";
        public string end_date { get; set; } = "";
        public string status { get; set; } = "Đang diễn ra";
        public string description { get; set; } = "";
    }

    public class PromotionModel
    {
        public string promo_code { get; set; } = "";
        public int campaign_id { get; set; } = 1;
        public string campaign_code { get; set; } = "";
        public string campaign_name { get; set; } = "";
        public string campaign_status { get; set; } = "Đang diễn ra";
        public int discount_percent { get; set; }
        public string description { get; set; } = "";
        public double min_order_value { get; set; }
        public int min_qty { get; set; } = 1;
        public string condition_type { get; set; } = "NONE";
        public string promo_type { get; set; } = "NO_CONDITION";
        public string target_category { get; set; } = "";
        public int target_product_id { get; set; }
        public string target_product_name { get; set; } = "";
        public int usage_limit { get; set; }
        public double max_discount_amount { get; set; }
        public int per_user_limit { get; set; }
        public int used_order_count { get; set; }
        public List<PromoDetailModel> details { get; set; } = new();
    }

    public class AddressModel
    {
        public int address_id { get; set; }
        public int user_id { get; set; }
        public string recipient_name { get; set; } = "";
        public string phone { get; set; } = "";
        public string shipping_address { get; set; } = "";
        public string label { get; set; } = "Nhà riêng";
        public int is_default { get; set; }
    }

    public class OrderDetailModel
    {
        public int detail_id { get; set; }
        public int order_id { get; set; }
        public int product_id { get; set; }
        public string product_name { get; set; } = "";
        public int quantity { get; set; }
        public double unit_price { get; set; }
        public double line_total { get; set; }
    }

    public class OrderModel
    {
        public int order_id { get; set; }
        public string invoice_code { get; set; } = "";
        public int user_id { get; set; }
        public int employee_id { get; set; }
        public string employee_name { get; set; } = "";
        public string customer_name { get; set; } = "";
        public string shipping_address { get; set; } = "";
        public string items_summary { get; set; } = "";
        public double total_amount { get; set; }
        public double discount_amount { get; set; }
        public double final_amount { get; set; }
        public string payment_method { get; set; } = "";
        public string status { get; set; } = "Chờ xác nhận";
        public string promo_code { get; set; } = "";
        public string tax_code { get; set; } = "0316889922";
        public string created_at { get; set; } = "";
        public List<OrderDetailModel> details { get; set; } = new();
    }

    public class NotificationModel
    {
        public int notif_id { get; set; }
        public string target_role { get; set; } = "Customer";
        public int user_id { get; set; }
        public string title { get; set; } = "";
        public string message { get; set; } = "";
        public string order_code { get; set; } = "";
        public int is_read { get; set; }
        public string created_at { get; set; } = "";
    }

    public class ReviewModel
    {
        public int review_id { get; set; }
        public int product_id { get; set; }
        public int user_id { get; set; }
        public string customer_name { get; set; } = "";
        public int rating { get; set; } = 5;
        public string comment { get; set; } = "";
        public string created_at { get; set; } = "";
    }

    public class AppDataPayload
    {
        public List<ProductModel> products { get; set; } = new();
        public List<CartItemModel> cart { get; set; } = new();
        public double cartTotal { get; set; }
        public List<AddressModel> addresses { get; set; } = new();
        public List<CampaignModel> campaigns { get; set; } = new();
        public List<PromotionModel> promotions { get; set; } = new();
        public List<OrderModel> myOrders { get; set; } = new();
        public List<NotificationModel> notifications { get; set; } = new();
        public List<ReviewModel> reviews { get; set; } = new();
        public List<int> wishlistProductIds { get; set; } = new();
    }
}
