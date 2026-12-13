Bài giảng Dynamic programming — ALG.
Quy hoạch động lưu kết quả bài toán con có thể tái sử dụng.
Không phải mọi bài toán đệ quy đều có bài toán con chồng lặp.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Heap. Heap duy trì quan hệ thứ tự giữa cha và con. Đây là chủ đề khác, không phải quy tắc thay thế cho Dynamic programming.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
dp[0]=1, dp[1]=1, dp[n]=dp[n-1]+dp[n-2].
Kết quả quan sát: dp[4]=5.
Giải thích: dp[2]=2, dp[3]=3, dp[4]=5; tái sử dụng kết quả trước.