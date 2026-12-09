#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level6.flag"
/* Theo chuẩn IEEE 802.11, SSID dài tối đa 32 byte. */
#define SSID_MAX_LENGTH 32

struct wifi_config
{
    char ssid[SSID_MAX_LENGTH];
    char password[64];
    int channel;
};

static int load_flag(char *buffer, size_t size)
{
    FILE *file = fopen(FLAG_PATH, "r");

    if (file == NULL)
    {
        return 0;
    }
    if (fgets(buffer, (int)size, file) == NULL)
    {
        buffer[0] = '\0';
    }
    fclose(file);
    buffer[strcspn(buffer, "\r\n")] = '\0';
    return 1;
}

static int set_ssid(struct wifi_config *config, const char *ssid)
{
    size_t length = strlen(ssid);

    if (length == 0 || length > SSID_MAX_LENGTH)
    {
        return 0;
    }
    strncpy(config->ssid, ssid, sizeof(config->ssid));
    return 1;
}

static void print_status(const struct wifi_config *config)
{
    printf("SSID    : %s\n", config->ssid);
    printf("Mật khẩu: ********\n");
    printf("Kênh    : %d\n", config->channel);
}

int main(int argc, char *argv[])
{
    struct wifi_config config;

    memset(&config, 0, sizeof(config));
    config.channel = 6;
    if (!load_flag(config.password, sizeof(config.password)))
    {
        puts("Không đọc được flag. Vui lòng báo giảng viên.");
        return 1;
    }

    puts("=== Router TP-Home — Cấu hình Wi-Fi ===");

    if (argc != 2 || !set_ssid(&config, argv[1]))
    {
        printf("Nhập tên Wi-Fi mới (1-%d ký tự).\n", SSID_MAX_LENGTH);
        return 1;
    }

    puts("Đã lưu cấu hình.\n");
    print_status(&config);
    return 0;
}
