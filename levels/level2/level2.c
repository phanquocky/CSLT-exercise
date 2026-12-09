#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level2.flag"
#define KEY_LENGTH 14
#define PRODUCT_CODE "PHOT"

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

static int has_valid_format(const char *key)
{
    return strlen(key) == KEY_LENGTH && key[4] == '-' && key[9] == '-';
}

static int has_valid_product(const char *key)
{
    return strncmp(key, PRODUCT_CODE, 4) == 0;
}

static int has_valid_serial(const char *serial)
{
    int sum = 0;

    for (int i = 0; i < 4; i++)
    {
        if (serial[i] < '0' || serial[i] > '9')
        {
            return 0;
        }
        sum += serial[i] - '0';
    }
    return sum > 0 && sum % 7 == 0;
}

static int has_valid_checksum(const char *serial, const char *checksum)
{
    for (int i = 0; i < 4; i++)
    {
        if (checksum[i] != 'A' + (serial[i] - '0') + i)
        {
            return 0;
        }
    }
    return 1;
}

static int is_valid_license(const char *key)
{
    return has_valid_format(key) &&
           has_valid_product(key) &&
           has_valid_serial(key + 5) &&
           has_valid_checksum(key + 5, key + 10);
}

int main(int argc, char *argv[])
{
    puts("=== PhotoPro — Kích hoạt bản quyền ===");

    if (argc != 2)
    {
        puts("Nhập license key dạng XXXX-XXXX-XXXX.");
        return 1;
    }

    if (!is_valid_license(argv[1]))
    {
        puts("License key không hợp lệ.");
        return 1;
    }

    printf("Kích hoạt thành công! Mã kích hoạt: ");
    print_flag();
    return 0;
}
