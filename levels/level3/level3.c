#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level3.flag"
#define ACCOUNT_COUNT 3
#define MAX_COMMANDS 20
#define GIFT_CARD_PRICE 1000000LL

struct account
{
    int id;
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

static struct account *find_account(struct account accounts[], int id)
{
    for (int i = 0; i < ACCOUNT_COUNT; i++)
    {
        if (accounts[i].id == id)
        {
            return &accounts[i];
        }
    }
    return NULL;
}

static int transfer(struct account *from, struct account *to, long long amount)
{
    long long from_after;
    long long to_after;

    if (amount <= 0 || amount > from->balance)
    {
        return 0;
    }

    from_after = from->balance - amount;
    to_after = to->balance + amount;

    from->balance = from_after;
    to->balance = to_after;
    return 1;
}

static void print_balances(const struct account accounts[])
{
    for (int i = 0; i < ACCOUNT_COUNT; i++)
    {
        printf("  #%d %-6s %lld đ\n", accounts[i].id, accounts[i].owner, accounts[i].balance);
    }
}

int main(void)
{
    struct account accounts[ACCOUNT_COUNT] = {
        {1, "you", 100},
        {2, "you", 0},
        {3, "bank", 1000000000LL},
    };
    char line[128];
    int from_id;
    int to_id;
    long long amount;

    puts("=== SmartBank ===");
    puts("Lệnh: transfer <từ> <đến> <số tiền> | balance | giftcard");
    puts("Bạn sở hữu tài khoản #1 và #2. Thẻ quà tặng giá 1.000.000 đ.\n");

    for (int n = 0; n < MAX_COMMANDS && read_line(line, sizeof(line)); n++)
    {
        if (sscanf(line, "transfer %d %d %lld", &from_id, &to_id, &amount) == 3)
        {
            struct account *from = find_account(accounts, from_id);
            struct account *to = find_account(accounts, to_id);

            if (from == NULL || to == NULL)
            {
                puts("Tài khoản không tồn tại.");
            }
            else if (strcmp(from->owner, "you") != 0)
            {
                puts("Bạn chỉ được chuyển tiền từ tài khoản của mình.");
            }
            else if (!transfer(from, to, amount))
            {
                puts("Giao dịch không hợp lệ.");
            }
            else
            {
                printf("Đã chuyển %lld đ từ #%d sang #%d.\n", amount, from_id, to_id);
            }
        }
        else if (strcmp(line, "balance") == 0)
        {
            print_balances(accounts);
        }
        else if (strcmp(line, "giftcard") == 0)
        {
            if (accounts[0].balance < GIFT_CARD_PRICE)
            {
                puts("Tài khoản #1 không đủ tiền.");
                continue;
            }
            accounts[0].balance -= GIFT_CARD_PRICE;
            printf("Mã thẻ quà tặng: ");
            print_flag();
        }
        else
        {
            puts("Lệnh không hợp lệ.");
        }
    }
    return 0;
}
