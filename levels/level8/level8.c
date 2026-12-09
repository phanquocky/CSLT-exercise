#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level8.flag"
#define MAX_ATTEMPTS 3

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

static int read_line(char *buffer, size_t size)
{
    int c;

    if (fgets(buffer, (int)size, stdin) == NULL)
    {
        return 0;
    }
    if (strchr(buffer, '\n') == NULL)
    {
        while ((c = getchar()) != '\n' && c != EOF)
        {
        }
    }
    buffer[strcspn(buffer, "\r\n")] = '\0';
    return 1;
}

static void generate_pin(char *pin, size_t size)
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
    snprintf(pin, size, "%06u", value % 1000000u);
}

static void greet_user(void)
{
    char name[64] = "";

    printf("Mã sinh viên hoặc họ tên: ");
    if (read_line(name, sizeof(name)))
    {
        printf("\nXin chào %s!\n", name);
    }
}

static int verify_pin(const char *real_pin)
{
    int ok;
    char pin[16];

    for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)
    {
        printf("PIN (lần %d/%d): ", attempt, MAX_ATTEMPTS);
        if (!read_line(pin, sizeof(pin)))
        {
            break;
        }
        ok = strcmp(pin, real_pin) == 0;
        if (ok)
        {
            break;
        }
        puts("\nSai PIN.");
    }
    return ok;
}

int main(void)
{
    char real_pin[16];

    generate_pin(real_pin, sizeof(real_pin));
    puts("=== Tủ đồ thông minh — Thư viện ===");
    puts("Mã PIN 6 số của tủ đã được gửi qua SMS cho chủ tủ.");

    greet_user();

    if (verify_pin(real_pin))
    {
        printf("\nTủ số 42 đã mở. Bên trong có: ");
        print_flag();
    }
    else
    {
        puts("\nTủ vẫn khoá.");
    }
    return 0;
}
