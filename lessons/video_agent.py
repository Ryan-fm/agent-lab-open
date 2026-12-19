# /// script
# requires-python = ">=3.11"
# dependencies = ["langchain>=1,<2", "langgraph>=1,<2", "langgraph-checkpoint-sqlite>=3,<4"]
# ///
"""uv run video_agent.py   |   模型与渲染为模拟，工具、图、SQLite 检查点真实运行。"""
from typing import TypedDict, Annotated
from operator import add
from pathlib import Path
from tempfile import TemporaryDirectory

from langchain.agents import create_agent
from langchain.tools import tool
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langgraph.graph import StateGraph, START, END
from langgraph.types import Command, interrupt
from langgraph.checkpoint.sqlite import SqliteSaver

# 05A · 真实工具，固定模型响应，观察每个消息的角色。
@tool
def find_asset(asset_id: str) -> str:
    """查询当前演示素材是否就绪。"""
    return "ready" if asset_id == "bag-01" else "missing"

class FixtureModel(BaseChatModel):
    asset: str

    @property
    def _llm_type(self):
        return "video-fixture"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        if isinstance(messages[-1], ToolMessage):
            msg = AIMessage(content="已查询：" + messages[-1].content)
        else:
            msg = AIMessage(content="", tool_calls=[
                {"name": "find_asset", "args": {"asset_id": self.asset}, "id": "call-01"}
            ])
        return ChatResult(generations=[ChatGeneration(message=msg)])

def lookup(asset):
    agent = create_agent(model=FixtureModel(asset=asset), tools=[find_asset])
    result = agent.invoke({"messages": [{"role": "user", "content": "查素材 " + asset}]})
    msgs = result["messages"]
    for m in msgs:
        print(m.type, m.content, getattr(m, "tool_calls", ""), getattr(m, "tool_call_id", ""))
    # 业务状态来自工具返回；最后一句自然语言用于展示。
    assert msgs[-2].tool_call_id == msgs[-3].tool_calls[0]["id"]
    return msgs[-2].content

# 05B · 节点返回增量，边选路，并行结果通过 reducer 合并。
class Video(TypedDict, total=False):
    asset: str
    status: str
    approved: bool
    clips: Annotated[list[tuple[int, str]], add]
    result: str

def route(state):
    return "review" if state["status"] == "ready" else "missing"

def join(state):
    clips = sorted(state["clips"])
    if [i for i, _ in clips] != [1, 2]:
        raise ValueError("片段缺失或重复")
    return {"result": " + ".join(name for _, name in clips)}

# 05C · 恢复会重新进入 review，付费动作不能放在 interrupt 之前。
def review(state):
    decision = interrupt({"asset": state["asset"], "duration": 30})
    return {"approved": decision is True}

def build(store):
    graph = StateGraph(Video)
    graph.add_node("check", lambda s: {"status": lookup(s["asset"])})
    graph.add_node("missing", lambda s: {"result": "请补充素材"})
    graph.add_node("review", review)
    graph.add_node("cancel", lambda s: {"result": "已取消"})
    graph.add_node("dispatch", lambda s: {"clips": []})
    graph.add_node("part1", lambda s: {"clips": [(1, "开场")]})
    graph.add_node("part2", lambda s: {"clips": [(2, "结尾")]})
    graph.add_node("merge", join)
    graph.add_edge(START, "check")
    graph.add_conditional_edges("check", route, ["review", "missing"])
    graph.add_conditional_edges("review", lambda s: "dispatch" if s["approved"] else "cancel",
                                ["dispatch", "cancel"])
    for node in ["part1", "part2"]:
        graph.add_edge("dispatch", node)
    graph.add_edge(["part1", "part2"], "merge")
    for node in ["missing", "cancel", "merge"]:
        graph.add_edge(node, END)
    return graph.compile(checkpointer=store)

def run(db, thread, asset, accept, expected):
    config = {"configurable": {"thread_id": thread}}
    with SqliteSaver.from_conn_string(db) as store:
        result = build(store).invoke({"asset": asset}, config)
    if "__interrupt__" in result:
        print("暂停，数据库已关闭", result["__interrupt__"])
        # 重建图并重新打开文件。应用应验证审批人和任务归属。
        with SqliteSaver.from_conn_string(db) as store:
            result = build(store).invoke(Command(resume=accept), config)
    print(thread, result["result"])
    assert result["result"] == expected
    if expected != "开场 + 结尾":
        assert not result.get("clips")

if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        db = str(Path(folder) / "lesson.db")
        run(db, "v1", "unknown", True, "请补充素材")
        run(db, "v2", "bag-01", False, "已取消")
        run(db, "v3", "bag-01", True, "开场 + 结尾")
        assert join({"clips": [(2,"B"),(1,"A")]})["result"] == "A + B"
        print("三条路径和乱序合并检查均通过。")
