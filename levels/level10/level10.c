#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level10.flag"
#define FLASH_SIZE 64
#define RECORD_DATA 0x00
#define RECORD_EOF 0x01
/* Terminator canary: chứa '\0', '\n', '\r' và 0xff để các hàm xử lý chuỗi không thể ghi lại đúng giá trị. */
#define STACK_GUARD 0x000aff0dU

struct hex_record
{
    uint8_t length;
    uint16_t address;
    uint8_t type;
    uint8_t data[255];
};

struct bootloader
{
    uint8_t flash[FLASH_SIZE];
    uint32_t guard;
    uint32_t secure_boot;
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

static int hex_value(char c)
{
    if (c >= '0' && c <= '9')
    {
        return c - '0';
    }
    if (c >= 'A' && c <= 'F')
    {
        return c - 'A' + 10;
    }
    if (c >= 'a' && c <= 'f')
    {
        return c - 'a' + 10;
    }
    return -1;
}

static int parse_record(const char *line, struct hex_record *record)
{
    uint8_t bytes[260];
    size_t digits = strlen(line) - 1;
    size_t count = digits / 2;
    uint8_t sum = 0;

    if (line[0] != ':' || digits % 2 != 0 || count < 5 || count > sizeof(bytes))
    {
        return 0;
    }
    for (size_t i = 0; i < count; i++)
    {
        int high = hex_value(line[1 + 2 * i]);
        int low = hex_value(line[2 + 2 * i]);

        if (high < 0 || low < 0)
        {
            return 0;
        }
        bytes[i] = (uint8_t)(high << 4 | low);
        sum = (uint8_t)(sum + bytes[i]);
    }
    if (sum != 0 || count != (size_t)bytes[0] + 5)
    {
        return 0;
    }

    record->length = bytes[0];
    record->address = (uint16_t)(bytes[1] << 8 | bytes[2]);
    record->type = bytes[3];
    memcpy(record->data, &bytes[4], record->length);
    return 1;
}

static int flash_write(struct bootloader *boot, const struct hex_record *record)
{
    if (record->address >= sizeof(boot->flash))
    {
        return 0;
    }
    memcpy(&boot->flash[record->address], record->data, record->length);
    return 1;
}

int main(void)
{
    struct bootloader boot;
    struct hex_record record;
    char line[600];
    int line_number = 0;

    memset(boot.flash, 0xff, sizeof(boot.flash));
    boot.guard = STACK_GUARD;
    boot.secure_boot = 1;

    puts("=== IoT Bootloader v1.3 ===");
    puts("Gửi firmware dạng Intel HEX, mỗi dòng một record.\n");

    while (read_line(line, sizeof(line)))
    {
        line_number++;
        if (line[0] == '\0')
        {
            continue;
        }
        if (!parse_record(line, &record))
        {
            printf("Dòng %d: record sai định dạng hoặc sai checksum.\n", line_number);
            return 1;
        }
        if (record.type == RECORD_EOF)
        {
            break;
        }
        if (record.type != RECORD_DATA)
        {
            printf("Dòng %d: không hỗ trợ record loại %02X.\n", line_number, record.type);
            return 1;
        }
        if (!flash_write(&boot, &record))
        {
            printf("Dòng %d: địa chỉ 0x%04X nằm ngoài bộ nhớ flash.\n", line_number, record.address);
            return 1;
        }
        printf("Đã ghi %u byte tại 0x%04X.\n", record.length, record.address);
    }

    if (boot.guard != STACK_GUARD)
    {
        puts("*** stack smashing detected ***: bootloader dừng lại.");
        return 1;
    }
    if (boot.secure_boot)
    {
        puts("Secure boot: firmware chưa được nhà sản xuất ký. Từ chối khởi động.");
        return 1;
    }

    printf("Secure boot đang tắt. Khởi động firmware... Debug console: ");
    print_flag();
    return 0;
}
