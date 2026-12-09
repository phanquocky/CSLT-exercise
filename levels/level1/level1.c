#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level1.flag"
#define TICKET_PRICE 1000000
#define MAX_TICKETS_PER_ORDER 10000

static void print_flag(void)
{
    FILE *file = fopen(FLAG_PATH, "r");
    char flag[128];

    if (file == NULL)
    {
        puts("Không đọc được flag. Vui lòng báo giảng viên.");
        return;
    }
    if (fgets(flag, sizeof(flag), file) != NULL)
    {
        printf("%s", flag);
    }
    fclose(file);
}

static int parse_quantity(const char *text, int *quantity)
{
    size_t length = strlen(text);

    if (length == 0 || length > 9 || strspn(text, "0123456789") != length)
    {
        return 0;
    }
    *quantity = atoi(text);
    return *quantity >= 1 && *quantity <= MAX_TICKETS_PER_ORDER;
}

int main(int argc, char *argv[])
{
    int balance = 200000;
    int quantity;
    int total;

    puts("=== ConcertTix ===");
    printf("Vé VIP: %d đ/vé. Số dư ví: %d đ.\n\n", TICKET_PRICE, balance);

    if (argc != 2 || !parse_quantity(argv[1], &quantity))
    {
        printf("Nhập số vé muốn mua (1-%d).\n", MAX_TICKETS_PER_ORDER);
        return 1;
    }

    total = quantity * TICKET_PRICE;
    printf("Số vé     : %d\n", quantity);
    printf("Thành tiền: %d đ\n", total);

    if (total > balance)
    {
        puts("Số dư không đủ.");
        return 1;
    }

    balance -= total;
    printf("Thanh toán thành công! Số dư còn lại: %d đ\n", balance);
    printf("Mã vé của bạn: ");
    print_flag();
    return 0;
}
