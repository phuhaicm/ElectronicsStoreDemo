# Ghi chú cải thiện Điện Máy Việt

## Tham khảo giao diện

Đã xem [trang chủ GearVN](https://gearvn.com/) và một [trang chi tiết sản phẩm](https://gearvn.com/products/man-hinh-asus-proart-pa279crv-27-ips-4k-usbc-chuyen-do-hoa), cùng năm ảnh mẫu báo cáo và quản lý hóa đơn do cô gợi ý. Đây là đánh giá các trang đã xem, không phải toàn bộ chức năng của GearVN.

- Dùng đỏ đậm phối nền xám trung tính và các vùng trắng, với khung mảnh để phân biệt sản phẩm; giữ nhận diện riêng của đồ án.
- Ưu tiên hình đúng sản phẩm, cùng tỷ lệ và kích thước. Hiện một số ảnh minh họa không khớp tên sản phẩm; cần rà soát và thay bằng ảnh được phép sử dụng.
- Với dữ liệu đầy đủ, có thể thêm vài thông số quan trọng theo từng loại sản phẩm, thư viện ảnh, phần so sánh và thông tin bảo hành gần nút mua. Không nên hiển thị thông số hoặc chính sách chưa được xác minh.
- Trên điện thoại nên tiếp tục giảm chiều cao phần giới thiệu và khuyến mãi để người dùng đến danh sách sản phẩm nhanh hơn.

## Đối chiếu các ảnh cô gợi ý

- Các ảnh 1, 2, 4 và 5: trang quản trị đã có bộ lọc kỳ/năm, Top 5/10, bảng theo quý, biểu đồ và xem riêng từng sản phẩm. Đã kiểm tra Top 5 và thao tác xem biểu đồ riêng; bảng nay có thể cuộn ngang trên màn hình hẹp.
- Ảnh 3: trang quản lý hóa đơn đã có danh sách, lọc, phân trang và vùng chi tiết; đã kiểm tra trang tải được danh sách. Cần kiểm thử sâu các thao tác cập nhật trạng thái và xuất báo cáo với dữ liệu thử riêng.

## Logic đã cải thiện

- Bỏ giá gốc, nhãn giảm giá và đánh giá mặc định giả; sản phẩm chưa có đánh giá được ghi rõ. Chưa có dữ liệu giá gốc thực tế để tính giảm giá.
- Bảng thống kê thay đổi cột theo kỳ và tách tổng Top N khỏi tổng toàn bộ; đã thử tháng, quý, ba năm và Top 5. Bỏ ước tính lãi gộp 18%; thu trừ chi nhập kho được ghi rõ không phải lợi nhuận.
- Đặt hàng kiểm tra lại giá, số lượng, tồn kho và điều kiện voucher tại máy chủ. Tạo đơn, trừ kho và ghi chi tiết được xử lý trong giao dịch; đã kiểm thử đồng thời và hoàn tác lỗi với CSDL riêng.
- Các API `/api/admin/*` yêu cầu phiên quản trị do máy chủ cấp. Phiên hết hạn sau tám giờ hoặc khi đăng xuất; cần khởi động lại server để sử dụng.

## Cần tiếp tục

1. **Bảo mật:** phiên admin chưa bảo vệ các API khách hàng. Cần xác thực và kiểm tra quyền sở hữu dữ liệu cho toàn bộ API, băm mật khẩu, thay tài khoản mặc định và bổ sung giới hạn đăng nhập trước khi triển khai thực tế. Phiên admin hiện lưu trong bộ nhớ nên mất khi server khởi động lại.
2. **Báo cáo:** thống nhất trạng thái và thời điểm ghi nhận doanh thu, hoàn/hủy, múi giờ và phương pháp giá vốn; đối chiếu số liệu bảng, biểu đồ và file PDF. Báo cáo PDF chưa được xác minh theo mọi bộ lọc kỳ.
3. **Khuyến mãi:** chưa có dữ liệu giới hạn số lần dùng hoặc mức giảm tối đa theo số tiền; cần thiết kế quy tắc và cơ sở dữ liệu trước khi triển khai.
4. **Thông tin sản phẩm:** thiết kế dữ liệu thông số theo danh mục, biến thể, nhiều ảnh và so sánh sản phẩm trước khi bổ sung giao diện tương ứng.
5. **Kiểm thử:** kiểm thử sâu các thao tác cập nhật trạng thái và xuất báo cáo với dữ liệu thử riêng; rà soát và thay ảnh minh họa không khớp bằng ảnh được phép sử dụng.
