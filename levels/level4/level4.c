#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>

#define FLAG_PATH "/opt/flags/level4.flag"
#define DIAMOND_THRESHOLD 1000000000LL

struct wallet
{
    char owner[16];
    long long balance;
};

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

static int parse_amount(const char *text, int *amount)
{
    char *end;
    long value;

    errno = 0;
    value = strtol(text, &end, 10);
    if (errno != 0 || end == text || *end != '\0' || value < INT_MIN || value > INT_MAX)
    {
        return 0;
    }
    *amount = (int)value;
    return 1;
}

static int withdraw(struct wallet *wallet, int amount)
{
    /* Nhiều người gõ "-50000" khi muốn rút 50000. */
    amount = abs(amount);

    if (amount == 0 || amount > wallet->balance)
    {
        return 0;
    }
    wallet->balance -= amount;
    return 1;
}

int main(int argc, char *argv[])
{
    struct wallet wallet = {"an", 50000};
    int amount;

    puts("=== ConcertPay ===");
    printf("Chủ ví: %s. Số dư: %lld đ.\n", wallet.owner, wallet.balance);
    printf("Số dư từ %lld đ được nâng hạng Kim Cương.\n\n", DIAMOND_THRESHOLD);

    if (argc != 2 || !parse_amount(argv[1], &amount))
    {
        puts("Nhập số tiền muốn rút.");
        return 1;
    }

    if (!withdraw(&wallet, amount))
    {
        puts("Giao dịch không hợp lệ.");
        return 1;
    }

    printf("Rút tiền thành công. Số dư: %lld đ\n", wallet.balance);

    if (wallet.balance >= DIAMOND_THRESHOLD)
    {
        printf("Chúc mừng hội viên Kim Cương! Quà của bạn: ");
        print_flag();
    }
    return 0;
}
