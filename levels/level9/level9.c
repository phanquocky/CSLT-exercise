#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level9.flag"

struct note
{
    char text[32];
    struct note *next;
};

struct session
{
    char user[16];
    char role[16];
    long login_time;
};

static struct note *head = NULL;
static struct note *selected = NULL;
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

static struct note *find_note(int index)
{
    struct note *current = head;

    if (index < 0)
    {
        return NULL;
    }
    for (int i = 0; current != NULL && i < index; i++)
    {
        current = current->next;
    }
    return current;
}

static void add_note(const char *text)
{
    struct note *node = malloc(sizeof(*node));
    struct note **tail = &head;

    if (node == NULL)
    {
        return;
    }
    snprintf(node->text, sizeof(node->text), "%s", text);
    node->next = NULL;

    while (*tail != NULL)
    {
        tail = &(*tail)->next;
    }
    *tail = node;
}

static int delete_note(int index)
{
    struct note **link = &head;
    struct note *victim;

    if (index < 0)
    {
        return 0;
    }
    for (int i = 0; *link != NULL && i < index; i++)
    {
        link = &(*link)->next;
    }
    if (*link == NULL)
    {
        return 0;
    }

    victim = *link;
    *link = victim->next;
    free(victim);
    return 1;
}

static void list_notes(void)
{
    int index = 0;

    for (struct note *node = head; node != NULL; node = node->next)
    {
        printf("[%d] %s%s\n", index++, node->text, node == selected ? "  <- đang chọn" : "");
    }
}

static void login(const char *user)
{
    if (session != NULL)
    {
        puts("Bạn đã đăng nhập rồi.");
        return;
    }
    if (strcmp(user, "admin") == 0)
    {
        puts("Tài khoản admin chỉ đăng nhập được từ mạng nội bộ.");
        return;
    }

    session = malloc(sizeof(*session));
    if (session == NULL)
    {
        return;
    }
    snprintf(session->user, sizeof(session->user), "%s", user);
    snprintf(session->role, sizeof(session->role), "%s", "guest");
    session->login_time = 0;
    printf("Xin chào %s (%s).\n", session->user, session->role);
}

int main(void)
{
    char line[128];
    char user[64];
    int index;

    puts("=== QuickNote — Đồng bộ ghi chú ===");
    puts("Lệnh: add <nội dung> | list | select <i> | edit <nội dung> | delete <i>");
    puts("      login <tên> | whoami | admin\n");

    while (read_line(line, sizeof(line)))
    {
        if (strncmp(line, "add ", 4) == 0)
        {
            add_note(line + 4);
        }
        else if (strcmp(line, "list") == 0)
        {
            list_notes();
        }
        else if (sscanf(line, "select %d", &index) == 1)
        {
            selected = find_note(index);
            puts(selected != NULL ? "Đã chọn." : "Không có ghi chú này.");
        }
        else if (strncmp(line, "edit ", 5) == 0)
        {
            if (selected == NULL)
            {
                puts("Chưa chọn ghi chú.");
                continue;
            }
            snprintf(selected->text, sizeof(selected->text), "%s", line + 5);
            puts("Đã sửa.");
        }
        else if (sscanf(line, "delete %d", &index) == 1)
        {
            puts(delete_note(index) ? "Đã xoá." : "Không có ghi chú này.");
        }
        else if (sscanf(line, "login %63s", user) == 1)
        {
            login(user);
        }
        else if (strcmp(line, "whoami") == 0)
        {
            if (session == NULL)
            {
                puts("Chưa đăng nhập.");
                continue;
            }
            printf("%.16s (%.16s)\n", session->user, session->role);
        }
        else if (strcmp(line, "admin") == 0)
        {
            if (session == NULL || strcmp(session->role, "admin") != 0)
            {
                puts("Chỉ admin mới vào được trang quản trị.");
                continue;
            }
            printf("Trang quản trị — khoá sao lưu: ");
            print_flag();
        }
        else
        {
            puts("Lệnh không hợp lệ.");
        }
    }
    return 0;
}
