#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level5.flag"
#define VOUCHER_PREFIX "TRASUA-"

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

static void generate_voucher(char *voucher, size_t size)
{
    FILE *random = fopen("/dev/urandom", "rb");
    unsigned int value = 0;

    if (random != NULL)
    {
        if (fread(&value, sizeof(value), 1, random) != 1)
        {
            value = 0;
        }
        fclose(random);
    }
    snprintf(voucher, size, "%s%06u", VOUCHER_PREFIX, value % 1000000u);
}

static int is_valid_voucher(const char *code, const char *voucher)
{
    size_t length = strlen(code);

    if (length == 0)
    {
        return 0;
    }
    return strncmp(code, voucher, length) == 0;
}

int main(int argc, char *argv[])
{
    char voucher[32];

    generate_voucher(voucher, sizeof(voucher));

    puts("=== Trà Sữa Mây ===");
    puts("Mỗi ngày quán gửi riêng một mã voucher \"Miễn phí 1 ly\" cho khách quen.\n");

    if (argc != 2)
    {
        puts("Nhập mã voucher.");
        return 1;
    }

    int valid = is_valid_voucher(argv[1], voucher);

    if (valid)
    {
        printf("Áp dụng voucher thành công! Mã nhận ly miễn phí: ");
        print_flag();
    }
    else
    {
        puts("Mã voucher không hợp lệ.");
    }

    printf("\nVoucher đúng của lượt này là %s, lượt sau sẽ là mã khác.\n", voucher);
    return valid ? 0 : 1;
}
