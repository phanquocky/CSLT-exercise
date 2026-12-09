#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level11.flag"
#define MAX_ORDER_BYTES 4096
#define MAX_QUANTITY 999
#define ROLE_CUSTOMER 0
#define ROLE_STAFF 1
#define ROLE_ADMIN 2

struct order_line
{
    char sku[12];
    int quantity;
};

struct order
{
    struct order_line *lines;
    int capacity;
    int count;
};

struct session
{
    char user[12];
    int role;
};

static struct order order = {NULL, 0, 0};
static struct session *session = NULL;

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

static const char *role_name(int role)
{
    switch (role)
    {
    case ROLE_CUSTOMER:
        return "khách hàng";
    case ROLE_STAFF:
        return "nhân viên";
    case ROLE_ADMIN:
        return "quản trị";
    default:
        return "không xác định";
    }
}

static int create_order(int capacity)
{
    int bytes = capacity * sizeof(struct order_line);

    if (order.lines != NULL)
    {
        puts("Bạn đã có một đơn hàng.");
        return 0;
    }
    if (capacity <= 0 || bytes <= 0 || bytes > MAX_ORDER_BYTES)
    {
        printf("Đơn hàng tối đa %d byte.\n", MAX_ORDER_BYTES);
        return 0;
    }

    order.lines = malloc(bytes);
    if (order.lines == NULL)
    {
        return 0;
    }
    order.capacity = capacity;
    order.count = 0;
    return 1;
}

static int add_line(const char *sku, int quantity)
{
    struct order_line *line;

    if (order.lines == NULL)
    {
        puts("Chưa tạo đơn hàng.");
        return 0;
    }
    if (order.count >= order.capacity)
    {
        puts("Đơn hàng đã đủ số dòng.");
        return 0;
    }
    if (quantity < 1 || quantity > MAX_QUANTITY)
    {
        printf("Số lượng phải từ 1 đến %d.\n", MAX_QUANTITY);
        return 0;
    }

    line = &order.lines[order.count++];
    snprintf(line->sku, sizeof(line->sku), "%s", sku);
    line->quantity = quantity;
    return 1;
}

static void login(const char *user)
{
    if (session != NULL)
    {
        puts("Bạn đã đăng nhập rồi.");
        return;
    }
    session = malloc(sizeof(*session));
    if (session == NULL)
    {
        return;
    }
    snprintf(session->user, sizeof(session->user), "%s", user);
    session->role = ROLE_CUSTOMER;
    printf("Xin chào %s (%s).\n", session->user, role_name(session->role));
}

int main(void)
{
    char line[128];
    char text[64];
    int number;

    puts("=== B2B Mart — Đặt hàng sỉ ===");
    puts("Lệnh: order <số dòng> | add <mã hàng> <số lượng> | view");
    puts("      login <tên> | whoami | prices\n");

    while (read_line(line, sizeof(line)))
    {
        if (sscanf(line, "order %d", &number) == 1)
        {
            if (create_order(number))
            {
                printf("Đã tạo đơn hàng %d dòng.\n", number);
            }
        }
        else if (sscanf(line, "add %63s %d", text, &number) == 2)
        {
            if (add_line(text, number))
            {
                printf("Đã thêm dòng %d.\n", order.count);
            }
        }
        else if (strcmp(line, "view") == 0)
        {
            for (int i = 0; i < order.count; i++)
            {
                printf("  %2d. %-11s x%d\n", i + 1, order.lines[i].sku, order.lines[i].quantity);
            }
        }
        else if (sscanf(line, "login %63s", text) == 1)
        {
            login(text);
        }
        else if (strcmp(line, "whoami") == 0)
        {
            if (session == NULL)
            {
                puts("Chưa đăng nhập.");
                continue;
            }
            printf("%.11s (%s)\n", session->user, role_name(session->role));
        }
        else if (strcmp(line, "prices") == 0)
        {
            if (session == NULL || session->role != ROLE_ADMIN)
            {
                puts("Chỉ quản trị viên mới xem được giá nhập.");
                continue;
            }
            printf("Bảng giá nhập từ nhà cung cấp: ");
            print_flag();
        }
        else
        {
            puts("Lệnh không hợp lệ.");
        }
    }
    return 0;
}
